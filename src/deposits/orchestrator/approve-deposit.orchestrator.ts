import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  DepositCoverage,
  DepositRecord,
  DepositStatus,
  Prisma,
  Reservation,
  ReservationStatus,
} from '@prisma/client';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { DepositsRepository } from '../repositories/deposits.repositories';
import { ReservationsRepository } from '../../reservations/repositories/reservations.repository';
import { ConfirmDepositOrchestrator } from '../../reservations/orchestrators/confirm-deposit.orchestrator';
import { DepositCreditService } from '../../reservations/service/deposit-credit.service';
import { AvailabilityRepository } from '../../reservations/repositories/availability.repository';
import { GhostSlotService } from '../../reservations/service/ghost-slot.service';
import { allocateTransfer } from '../domain/allocate-transfer';
import { getDayBoundaries } from '../../reservations/domain/day-boundaries';
import { AppException } from '../../common/errors/app.exception';
import type { ApproveScope } from '../dto/approve-deposit.dto';

export interface ApproveDepositCommand {
  reservationId: string;
  /** Nulo cuando la aprobación la hace el sistema por un comprobante válido. */
  adminUserId: string | null;
  coverage: DepositCoverage;
  amount?: number;
  scope?: ApproveScope;
  /** El administrador confirma aunque el cupo de una cita fantasma ya lo tomó otra persona. */
  force?: boolean;
}

export interface ApproveTransferCommand {
  /** La cita a la que va el comprobante. */
  reservationId: string;
  /** Monto de la transferencia, en miles de COP. */
  amount: number;
  /** Anticipo mínimo por cita, en miles de COP. */
  minimum: number;
}

export interface ApproveDepositResult {
  approvedReservationIds: string[];
  depositId: string | null;
}

/** Varias citas, cada una con revisión de cupo y abono propio: más margen que el predeterminado. */
const TRANSFER_TRANSACTION = { timeout: 15_000, maxWait: 5_000 } as const;

@Injectable()
export class ApproveDepositOrchestrator {
  private readonly logger = new Logger(ApproveDepositOrchestrator.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly repository: DepositsRepository,
    private readonly reservationsRepository: ReservationsRepository,
    private readonly confirmDepositOrchestrator: ConfirmDepositOrchestrator,
    private readonly depositCredit: DepositCreditService,
    private readonly availabilityRepository: AvailabilityRepository,
    private readonly ghostSlot: GhostSlotService,
  ) {}

  async execute(command: ApproveDepositCommand): Promise<ApproveDepositResult> {
    const anchor = await this.reservationsRepository.findById(
      command.reservationId,
    );
    if (!anchor) throw new NotFoundException('Reserva no encontrada');

    if (anchor.status !== ReservationStatus.PENDIENTE_DEPOSITO) {
      return this.approvePendingProofOnly(anchor, command);
    }
    return this.approveAndConfirm(anchor, command);
  }

  private async approveAndConfirm(
    anchor: Reservation,
    command: ApproveDepositCommand,
  ): Promise<ApproveDepositResult> {
    const group =
      (command.scope ?? 'GROUP') === 'SINGLE'
        ? [anchor]
        : await this.findGroup(anchor);

    const { confirmed, depositId } = await this.prisma.client.$transaction(
      async (tx) => {
        const confirmedRows: Reservation[] = [];
        const needsPayment: Reservation[] = [];

        await this.assertGhostsHaveRoom(tx, group, command.force === true);

        for (const reservation of group) {
          confirmedRows.push(
            await this.confirmDepositOrchestrator.confirmStatus(
              reservation.id,
              tx,
            ),
          );
          const coveredByCredit = await this.depositCredit.isCoveredByCredit(
            reservation,
            tx,
          );
          if (!coveredByCredit) needsPayment.push(reservation);
        }

        if (needsPayment.length === 0) {
          return { confirmed: confirmedRows, depositId: null };
        }

        const payer =
          needsPayment.find((r) => r.id === anchor.id) ?? needsPayment[0];
        const latest = await this.repository.findLatestByReservationId(
          payer.id,
          tx,
        );
        const hasProof =
          latest !== null && latest.status !== DepositStatus.RECHAZADO;
        if (!hasProof && command.amount === undefined) {
          return { confirmed: confirmedRows, depositId: null };
        }
        const amount = this.requireAmount(command.amount);
        const deposit = await this.resolveConfirmedDeposit(
          latest,
          payer.id,
          command,
          amount,
          tx,
        );

        const coveredIds = needsPayment
          .filter((r) => r.id !== payer.id)
          .map((r) => r.id);
        await this.reservationsRepository.setCoveredByDeposit(
          coveredIds,
          deposit.id,
          tx,
        );

        return { confirmed: confirmedRows, depositId: deposit.id };
      },
    );

    for (const reservation of confirmed) {
      await this.confirmDepositOrchestrator.afterConfirmed(reservation);
    }

    return {
      approvedReservationIds: confirmed.map((r) => r.id),
      depositId,
    };
  }

  /**
   * Con los cupos bloqueados, una cita fantasma solo se confirma si su cupo
   * sigue libre. El administrador puede forzarlo (sobrecupo) a propósito.
   */
  private async assertGhostsHaveRoom(
    tx: Prisma.TransactionClient,
    reservations: readonly Reservation[],
    force: boolean,
  ): Promise<void> {
    await this.availabilityRepository.lockSlots(
      tx,
      reservations.map((r) => ({
        date: r.scheduledStart,
        categoryId: r.categoryId,
      })),
    );
    if (force) return;
    const now = new Date();
    for (const reservation of reservations) {
      const fresh = await this.reservationsRepository.findById(
        reservation.id,
        tx,
      );
      if (fresh) await this.ghostSlot.assertHasRoom(tx, fresh, now);
    }
  }

  /**
   * Un comprobante válido que paga varias citas: cada cita independiente (o
   * combinación) recibe su propio abono. La cita del comprobante va primero y
   * después las más próximas, hasta cubrir lo que alcanza el monto. Todo o
   * nada: si algo falla no queda ninguna cita a medias.
   */
  async executeTransfer(
    command: ApproveTransferCommand,
  ): Promise<ApproveDepositResult> {
    const anchor = await this.reservationsRepository.findById(
      command.reservationId,
    );
    if (!anchor) throw new NotFoundException('Reserva no encontrada');
    if (anchor.status !== ReservationStatus.PENDIENTE_DEPOSITO) {
      throw new AppException('DEPOSIT_NOT_PENDING', {
        details: {
          reservationId: anchor.id,
          reservationStatus: anchor.status,
          depositStatus: null,
        },
      });
    }

    const outcome = await this.prisma.client.$transaction(async (tx) => {
      const now = new Date();
      const pending = await this.reservationsRepository.findPendingForTransfer(
        anchor.clientId,
        now,
        anchor.createdAt,
        tx,
      );
      await this.availabilityRepository.lockSlots(
        tx,
        [anchor, ...pending].map((r) => ({
          date: r.scheduledStart,
          categoryId: r.categoryId,
        })),
      );

      const proof = await this.repository.findLatestByReservationId(
        anchor.id,
        tx,
      );
      if (!proof || proof.status !== DepositStatus.PENDIENTE) {
        throw new AppException('DEPOSIT_NOT_PENDING', {
          details: {
            reservationId: anchor.id,
            reservationStatus: anchor.status,
            depositStatus: proof?.status ?? null,
          },
        });
      }

      const fresh = await this.reservationsRepository.findById(anchor.id, tx);
      if (!fresh || fresh.status !== ReservationStatus.PENDIENTE_DEPOSITO) {
        throw new AppException('RESERVATION_CONCURRENT_CHANGE');
      }

      const units = await this.buildUnits(fresh, pending, tx);
      const slots = Math.max(
        allocateTransfer(command.amount, command.minimum, units.length).length,
        0,
      );
      const selected: Reservation[][] = [];
      const confirmed: Reservation[] = [];
      for (const [index, unit] of units.entries()) {
        if (selected.length === slots) break;
        const room = await this.unitHasRoom(tx, unit, now);
        if (!room) {
          if (index === 0) {
            // El comprobante es de esta cita: sin cupo, lo revisa una persona.
            throw new AppException('RESERVATION_SLOT_TAKEN', {
              details: { reservationId: anchor.id },
            });
          }
          continue;
        }
        selected.push(unit);
        // Se confirma ya, dentro de la transacción: así el cupo de esta cita
        // cuenta al revisar la siguiente y dos fantasmas no se pisan.
        for (const member of unit) {
          confirmed.push(
            await this.confirmDepositOrchestrator.confirmStatus(member.id, tx),
          );
        }
      }
      const amounts = allocateTransfer(
        command.amount,
        command.minimum,
        selected.length,
      );
      if (selected.length === 0 || amounts.length !== selected.length) {
        throw new AppException('DEPOSIT_AMOUNT_REQUIRED');
      }

      let anchorDepositId = '';
      for (const [index, unit] of selected.entries()) {
        const payer = unit[0];
        let depositId: string;
        if (index === 0) {
          const applied = await this.repository.markConfirmedIfPending(
            proof.id,
            null,
            DepositCoverage.ANTICIPO,
            amounts[index],
            tx,
          );
          if (!applied) {
            throw new AppException('DEPOSIT_CONCURRENT_CHANGE', {
              details: { depositId: proof.id },
            });
          }
          depositId = proof.id;
          anchorDepositId = proof.id;
        } else {
          const copy = await this.repository.createConfirmedCopy(
            proof,
            payer.id,
            null,
            DepositCoverage.ANTICIPO,
            amounts[index],
            tx,
          );
          depositId = copy.id;
        }
        await this.reservationsRepository.setCoveredByDeposit(
          unit.slice(1).map((r) => r.id),
          depositId,
          tx,
        );
      }
      return { confirmed, depositId: anchorDepositId };
    }, TRANSFER_TRANSACTION);

    // Ya están confirmadas: si un aviso posterior falla, no deshace nada.
    for (const reservation of outcome.confirmed) {
      try {
        await this.confirmDepositOrchestrator.afterConfirmed(reservation);
      } catch (error) {
        this.logger.error(
          `Reserva ${reservation.id} confirmada, pero falló su aviso posterior: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    return {
      approvedReservationIds: outcome.confirmed.map((r) => r.id),
      depositId: outcome.depositId,
    };
  }

  /** Citas pagables como unidades independientes: la del comprobante primero. */
  private async buildUnits(
    anchor: Reservation,
    pending: readonly Reservation[],
    tx: Prisma.TransactionClient,
  ): Promise<Reservation[][]> {
    const byUnit = new Map<string, Reservation[]>();
    const anchorKey = anchor.comboGroupId ?? anchor.id;
    byUnit.set(anchorKey, [anchor]);
    for (const reservation of pending) {
      if (reservation.id === anchor.id) continue;
      const key = reservation.comboGroupId ?? reservation.id;
      const unit = byUnit.get(key) ?? [];
      unit.push(reservation);
      byUnit.set(key, unit);
    }
    const units: Reservation[][] = [];
    for (const [key, members] of byUnit) {
      const ordered = members.sort(
        (a, b) =>
          (a.id === anchor.id ? -1 : b.id === anchor.id ? 1 : 0) ||
          a.scheduledStart.getTime() - b.scheduledStart.getTime(),
      );
      // Una cita que ya se cubre con un crédito no necesita este abono.
      if (
        key !== anchorKey &&
        (await this.depositCredit.isCoveredByCredit(ordered[0], tx))
      ) {
        continue;
      }
      units.push(ordered);
    }
    const [first, ...rest] = units;
    rest.sort(
      (a, b) => a[0].scheduledStart.getTime() - b[0].scheduledStart.getTime(),
    );
    return [first, ...rest];
  }

  private async unitHasRoom(
    tx: Prisma.TransactionClient,
    unit: readonly Reservation[],
    now: Date,
  ): Promise<boolean> {
    for (const member of unit) {
      if (!(await this.ghostSlot.hasRoom(tx, member, now))) return false;
    }
    return true;
  }

  private async approvePendingProofOnly(
    reservation: Reservation,
    command: ApproveDepositCommand,
  ): Promise<ApproveDepositResult> {
    const latest = await this.repository.findLatestByReservationId(
      reservation.id,
    );
    if (!latest || latest.status !== DepositStatus.PENDIENTE) {
      throw new AppException('DEPOSIT_NOT_PENDING', {
        details: {
          reservationId: reservation.id,
          reservationStatus: reservation.status,
          depositStatus: latest?.status ?? null,
        },
      });
    }

    const amount = this.requireAmount(command.amount);
    const applied = await this.repository.markConfirmedIfPending(
      latest.id,
      command.adminUserId,
      command.coverage,
      amount,
    );
    if (!applied) {
      throw new AppException('DEPOSIT_CONCURRENT_CHANGE', {
        details: { depositId: latest.id },
      });
    }

    return { approvedReservationIds: [], depositId: latest.id };
  }

  private findGroup(anchor: Reservation) {
    const { dayStart, dayEnd } = getDayBoundaries(anchor.scheduledStart);
    return this.reservationsRepository.findByClientAndDayWithStatus(
      anchor.clientId,
      dayStart,
      dayEnd,
      ReservationStatus.PENDIENTE_DEPOSITO,
    );
  }

  private requireAmount(amount: number | undefined): number {
    if (amount === undefined) {
      throw new AppException('DEPOSIT_AMOUNT_REQUIRED');
    }
    return amount;
  }

  private async confirmPendingDeposit(
    depositId: string,
    command: ApproveDepositCommand,
    amount: number,
    tx: Prisma.TransactionClient,
  ): Promise<DepositRecord> {
    const applied = await this.repository.markConfirmedIfPending(
      depositId,
      command.adminUserId,
      command.coverage,
      amount,
      tx,
    );
    const confirmed = applied
      ? await this.repository.findById(depositId, tx)
      : null;
    if (!confirmed) {
      throw new AppException('DEPOSIT_CONCURRENT_CHANGE', {
        details: { depositId },
      });
    }
    return confirmed;
  }

  private resolveConfirmedDeposit(
    latest: DepositRecord | null,
    reservationId: string,
    command: ApproveDepositCommand,
    amount: number,
    tx: Prisma.TransactionClient,
  ): Promise<DepositRecord> {
    if (!latest || latest.status === DepositStatus.RECHAZADO) {
      return this.repository.createConfirmedWithoutProof(
        reservationId,
        command.adminUserId,
        command.coverage,
        amount,
        tx,
      );
    }

    if (latest.status === DepositStatus.PENDIENTE) {
      return this.confirmPendingDeposit(latest.id, command, amount, tx);
    }

    if (latest.status === DepositStatus.CONFIRMADO) {
      return Promise.resolve(latest);
    }

    throw new AppException('DEPOSIT_NOT_PENDING', {
      details: { reservationId, depositStatus: latest.status },
    });
  }
}
