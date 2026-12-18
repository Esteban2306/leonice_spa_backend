import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Reservation, ReservationStatus } from '@prisma/client';
import { Queue } from 'bullmq';
import {
  JOB_NAMES,
  QUEUE_NAMES,
} from '../../infrastructure/queue/queue.constants';
import { AvailabilityRepository } from '../repositories/availability.repository';
import { ReservationsRepository } from '../repositories/reservations.repository';
import { NO_SHOW_GRACE_MS } from '../domain/reservation-timing.constants';
import { placementRejectionException } from '../domain/placement-rejection.exception';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { computeDepositDeadlines } from '../domain/slot-holding';
import { DepositDeadlineService } from './deposit-deadline.service';
import { readSlotHoldConfig } from './reservation-flow-settings';
import { PlacementCheckService } from './placement-check.service';
import { AppException } from '../../common/errors/app.exception';
import type { ErrorCode } from '../../common/errors/error-catalog';

export const RESCHEDULABLE_STATUSES: readonly ReservationStatus[] = [
  ReservationStatus.PENDIENTE_DEPOSITO,
  ReservationStatus.CONFIRMADA,
];

export const RESCHEDULE_ERROR_CODES = {
  NOT_RESCHEDULABLE: 'RESERVATION_NOT_RESCHEDULABLE',
  SAME_SLOT: 'RESERVATION_RESCHEDULE_SAME_SLOT',
  CONCURRENT_CHANGE: 'RESERVATION_RESCHEDULE_CONCURRENT_CHANGE',
} as const satisfies Record<string, ErrorCode>;

export interface RescheduleInPlaceResult {
  reservation: Reservation;
  previousScheduledStart: Date;
}

@Injectable()
export class ReservationRescheduler {
  private readonly logger = new Logger(ReservationRescheduler.name);

  constructor(
    private readonly availabilityRepository: AvailabilityRepository,
    private readonly reservationsRepository: ReservationsRepository,
    private readonly placementCheck: PlacementCheckService,
    @InjectQueue(QUEUE_NAMES.RESERVATION_TIMEOUTS)
    private readonly timeoutsQueue: Queue,
    private readonly prisma: PrismaService,
    private readonly depositDeadline: DepositDeadlineService,
  ) {}

  async execute(
    reservationId: string,
    newScheduledStart: Date,
  ): Promise<RescheduleInPlaceResult> {
    const initial = await this.reservationsRepository.findById(reservationId);
    if (!initial) throw new NotFoundException('Reserva no encontrada');
    this.assertReschedulable(initial, initial.status);

    const holdConfig = await readSlotHoldConfig(this.prisma);
    const outcome = await this.availabilityRepository.withCategoryLock(
      initial.categoryId,
      newScheduledStart,
      async (tx) => {
        const current = await this.reservationsRepository.findById(
          reservationId,
          tx,
        );
        if (!current) throw new NotFoundException('Reserva no encontrada');
        this.assertReschedulable(current, current.status);

        if (current.scheduledStart.getTime() === newScheduledStart.getTime()) {
          throw new AppException(RESCHEDULE_ERROR_CODES.SAME_SLOT);
        }

        const newScheduledEnd = new Date(
          newScheduledStart.getTime() + current.finalDurationMinutes * 60_000,
        );

        const decision = await this.placementCheck.evaluate(tx, {
          clientId: current.clientId,
          dependentId: current.dependentId,
          categoryId: current.categoryId,
          treatmentId: current.treatmentId,
          start: newScheduledStart,
          end: newScheduledEnd,
          excludeReservationId: current.id,
        });
        if (!decision.ok) throw placementRejectionException(decision.reason);

        const applied =
          await this.reservationsRepository.updateScheduleIfCurrent(
            current.id,
            { status: current.status, scheduledStart: current.scheduledStart },
            {
              scheduledStart: newScheduledStart,
              scheduledEnd: newScheduledEnd,
            },
            tx,
          );
        if (!applied) {
          throw new AppException(RESCHEDULE_ERROR_CODES.CONCURRENT_CHANGE);
        }

        // El reloj del abono no se reinicia al reagendar: los plazos se
        // recalculan con la misma hora de inicio del reloj y la nueva hora de la
        // cita (el plazo nunca pasa de la hora de la cita ni se queda en la vieja).
        if (
          holdConfig.enabled &&
          current.status === ReservationStatus.PENDIENTE_DEPOSITO &&
          current.depositClockStartedAt &&
          current.depositExpiresAt
        ) {
          const next = computeDepositDeadlines(
            current.depositClockStartedAt,
            newScheduledStart,
            holdConfig,
          );
          await tx.reservation.update({
            where: { id: current.id },
            data: {
              slotHeldUntil: next.slotHeldUntil,
              depositExpiresAt: next.depositExpiresAt,
            },
          });
        }

        const updated = await this.reservationsRepository.findById(
          current.id,
          tx,
        );
        if (!updated) throw new NotFoundException('Reserva no encontrada');

        return {
          reservation: updated,
          previousScheduledStart: current.scheduledStart,
        };
      },
    );

    const rescheduled = outcome.reservation;
    if (
      rescheduled.status === ReservationStatus.PENDIENTE_DEPOSITO &&
      rescheduled.depositExpiresAt &&
      holdConfig.enabled
    ) {
      // Los avisos y la cancelación se programan con los plazos nuevos.
      await this.depositDeadline.scheduleHoldFlow(rescheduled.id, {
        slotHeldUntil: rescheduled.slotHeldUntil ?? null,
        depositExpiresAt: rescheduled.depositExpiresAt,
      });
    }

    if (outcome.reservation.status === ReservationStatus.CONFIRMADA) {
      await this.scheduleNoShowCheck(
        outcome.reservation.id,
        outcome.reservation.scheduledStart,
      );
    }

    return outcome;
  }

  private assertReschedulable(
    reservation: Pick<Reservation, 'id'>,
    status: ReservationStatus,
  ): void {
    if (!RESCHEDULABLE_STATUSES.includes(status)) {
      throw new AppException(RESCHEDULE_ERROR_CODES.NOT_RESCHEDULABLE, {
        message: `Solo se pueden reagendar reservas pendientes de depósito o confirmadas (estado actual: ${status}).`,
        details: { reservationId: reservation.id, status },
      });
    }
  }

  private async scheduleNoShowCheck(
    reservationId: string,
    scheduledStart: Date,
  ): Promise<void> {
    try {
      const delay = Math.max(
        scheduledStart.getTime() + NO_SHOW_GRACE_MS - Date.now(),
        0,
      );
      await this.timeoutsQueue.add(
        JOB_NAMES.NO_SHOW_CHECK,
        { reservationId },
        { delay },
      );
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `No se pudo reprogramar no-show-check de ${reservationId}; NO hay barrido que lo cubra: ${message}`,
      );
    }
  }
}
