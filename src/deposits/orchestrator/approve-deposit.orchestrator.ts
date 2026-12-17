import { Injectable, NotFoundException } from '@nestjs/common';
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
import { getDayBoundaries } from '../../reservations/domain/day-boundaries';
import { AppException } from '../../common/errors/app.exception';
import type { ApproveScope } from '../dto/approve-deposit.dto';

export interface ApproveDepositCommand {
  reservationId: string;
  adminUserId: string;
  coverage: DepositCoverage;
  amount?: number;
  scope?: ApproveScope;
}

export interface ApproveDepositResult {
  approvedReservationIds: string[];
  depositId: string | null;
}

@Injectable()
export class ApproveDepositOrchestrator {
  constructor(
    private readonly prisma: PrismaService,
    private readonly repository: DepositsRepository,
    private readonly reservationsRepository: ReservationsRepository,
    private readonly confirmDepositOrchestrator: ConfirmDepositOrchestrator,
    private readonly depositCredit: DepositCreditService,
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
    await this.prisma.client.$transaction(async (tx) => {
      const applied = await this.repository.markConfirmedIfPending(
        latest.id,
        command.adminUserId,
        command.coverage,
        amount,
        tx,
      );
      if (!applied) {
        throw new AppException('DEPOSIT_CONCURRENT_CHANGE', {
          details: { depositId: latest.id },
        });
      }
      await this.coverSameDayConfirmed(reservation, latest.id, command, tx);
    });

    return { approvedReservationIds: [], depositId: latest.id };
  }

  /**
   * Con citas que nacen confirmadas, un solo abono puede cubrir varias citas
   * del mismo día: las otras quedan cubiertas por él, igual que al aprobar un
   * grupo, para que al cobrar no se pida el abono de nuevo. Las que ya tienen
   * su propio abono o un crédito aplicado no se tocan.
   */
  private async coverSameDayConfirmed(
    anchor: Reservation,
    depositId: string,
    command: ApproveDepositCommand,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    if ((command.scope ?? 'GROUP') === 'SINGLE') return;
    if (anchor.status !== ReservationStatus.CONFIRMADA) return;
    const { dayStart, dayEnd } = getDayBoundaries(anchor.scheduledStart);
    const siblings =
      await this.reservationsRepository.findConfirmedWithoutDepositIds(
        anchor.clientId,
        dayStart,
        dayEnd,
        anchor.id,
        tx,
      );
    if (siblings.length === 0) return;
    await this.reservationsRepository.setCoveredByDeposit(
      siblings,
      depositId,
      tx,
    );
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
