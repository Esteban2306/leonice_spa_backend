import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { Queue } from 'bullmq';
import {
  JOB_NAMES,
  QUEUE_NAMES,
} from '../../infrastructure/queue/queue.constants';
import { getDayBoundaries } from '../domain/day-boundaries';
import { DEPOSIT_WINDOW_MS } from '../domain/reservation-timing.constants';
import { enqueueWithin } from '../../infrastructure/queue/enqueue-within';
import { NOTICE_JOB_OPTIONS } from '../../automation/domain/operational-notifications.constants';
import { ReservationsRepository } from '../repositories/reservations.repository';
import {
  depositHoldReminderAt,
  depositHoldReminderJobId,
  depositReminderAt,
  depositReminderJobId,
} from '../domain/deposit-reminder';

type PrismaClientOrTx = PrismaClient | Prisma.TransactionClient;

const BASE_CHANGE_LOOKAHEAD_MS = 365 * 24 * 60 * 60 * 1000;

export interface ExtendedDepositDeadline {
  reservationId: string;
  depositExpiresAt: Date;
}

@Injectable()
export class DepositDeadlineService {
  private readonly logger = new Logger(DepositDeadlineService.name);

  constructor(
    private readonly reservationsRepository: ReservationsRepository,
    @InjectQueue(QUEUE_NAMES.RESERVATION_TIMEOUTS)
    private readonly timeoutsQueue: Queue,
    @InjectQueue(QUEUE_NAMES.AUTOMATION_COMMUNICATIONS)
    private readonly communicationsQueue: Queue,
  ) {}

  computeExpiry(
    startedAt: Date,
    notAfter: Date,
    _client?: PrismaClientOrTx,
  ): Promise<Date> {
    return Promise.resolve(
      new Date(
        Math.min(startedAt.getTime() + DEPOSIT_WINDOW_MS, notAfter.getTime()),
      ),
    );
  }

  async extendForScheduleChange(
    date: Date,
    client: PrismaClientOrTx,
  ): Promise<ExtendedDepositDeadline[]> {
    const { dayStart, dayEnd } = getDayBoundaries(date);
    return this.extendRunningDuring({ from: dayStart, until: dayEnd }, client);
  }

  async extendForBaseScheduleChange(
    now: Date,
    client: PrismaClientOrTx,
  ): Promise<ExtendedDepositDeadline[]> {
    return this.extendRunningDuring(
      { from: now, until: new Date(now.getTime() + BASE_CHANGE_LOOKAHEAD_MS) },
      client,
    );
  }

  private async extendRunningDuring(
    range: { from: Date; until: Date },
    client: PrismaClientOrTx,
  ): Promise<ExtendedDepositDeadline[]> {
    const running =
      await this.reservationsRepository.findDepositDeadlinesRunningDuring(
        range,
        client,
      );

    const extended: ExtendedDepositDeadline[] = [];
    for (const reservation of running) {
      const current = reservation.depositExpiresAt!;
      const recomputed = await this.computeExpiry(
        reservation.depositClockStartedAt!,
        reservation.scheduledStart,
        client,
      );
      if (recomputed.getTime() <= current.getTime()) continue;

      const applied =
        await this.reservationsRepository.extendDepositDeadlineIfUnchanged(
          reservation.id,
          current,
          recomputed,
          client,
        );
      if (applied) {
        extended.push({
          reservationId: reservation.id,
          depositExpiresAt: recomputed,
        });
      }
    }
    return extended;
  }

  /**
   * Cita con cupo apartado por horas: la cancelación por falta de comprobante y
   * un solo recordatorio. Con tiempo de sobra, el recordatorio sale al pasar el
   * cupo apartado; si la cita está cerca, 30 minutos antes de que empiece.
   */
  async scheduleHoldFlow(
    reservationId: string,
    deadlines: { slotHeldUntil: Date | null; depositExpiresAt: Date },
  ): Promise<void> {
    const { slotHeldUntil, depositExpiresAt } = deadlines;
    await this.enqueueTimeout(reservationId, depositExpiresAt);
    const holdAt = slotHeldUntil
      ? depositHoldReminderAt(slotHeldUntil, depositExpiresAt, new Date())
      : null;
    if (holdAt) {
      await this.enqueueReminder(
        reservationId,
        depositExpiresAt,
        holdAt,
        'HOLD_ENDED',
        depositHoldReminderJobId(reservationId, depositExpiresAt),
      );
    } else if (!slotHeldUntil) {
      await this.scheduleReminder(reservationId, depositExpiresAt);
    }
  }

  async scheduleTimeout(reservationId: string, expiresAt: Date): Promise<void> {
    await this.enqueueTimeout(reservationId, expiresAt);
    await this.scheduleReminder(reservationId, expiresAt);
  }

  private async enqueueTimeout(
    reservationId: string,
    expiresAt: Date,
  ): Promise<void> {
    const lateFailure = (error: unknown) =>
      this.logger.error(
        `deposito-timeout de ${reservationId} no se encoló al volver Redis; lo cubrirá el barrido: ${error instanceof Error ? error.message : String(error)}`,
      );
    try {
      const outcome = await enqueueWithin(
        this.timeoutsQueue.add(
          JOB_NAMES.DEPOSITO_TIMEOUT,
          { reservationId },
          { delay: Math.max(expiresAt.getTime() - Date.now(), 0) },
        ),
        lateFailure,
      );
      if (outcome === 'DEFERRED') {
        this.logger.warn(
          `Redis no respondió a tiempo: deposito-timeout de ${reservationId} se encolará al reconectar y el barrido lo cubre si no`,
        );
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `No se pudo encolar deposito-timeout de ${reservationId}; lo cubrirá el barrido: ${message}`,
      );
    }
  }

  private async scheduleReminder(
    reservationId: string,
    expiresAt: Date,
  ): Promise<void> {
    const at = depositReminderAt(expiresAt, new Date());
    if (!at) return;
    await this.enqueueReminder(
      reservationId,
      expiresAt,
      at,
      'BEFORE_START',
      depositReminderJobId(reservationId, expiresAt),
    );
  }

  private async enqueueReminder(
    reservationId: string,
    expiresAt: Date,
    at: Date,
    kind: 'BEFORE_START' | 'HOLD_ENDED',
    jobId: string,
  ): Promise<void> {
    const lateFailure = (error: unknown) =>
      this.logger.warn(
        `El recordatorio de anticipo de ${reservationId} no se encoló al volver Redis: ${error instanceof Error ? error.message : String(error)}`,
      );
    try {
      await enqueueWithin(
        this.communicationsQueue.add(
          JOB_NAMES.SEND_CLIENT_DEPOSIT_REMINDER,
          { reservationId, expiresAt: expiresAt.toISOString(), kind },
          {
            ...NOTICE_JOB_OPTIONS,
            delay: Math.max(at.getTime() - Date.now(), 0),
            jobId,
          },
        ),
        lateFailure,
      );
    } catch (error: unknown) {
      this.logger.warn(
        `No se pudo encolar el recordatorio de anticipo de ${reservationId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
