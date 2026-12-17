import { isGhost } from '../../reservations/domain/slot-holding';
import { Injectable } from '@nestjs/common';
import { ReservationsRepository } from '../../reservations/repositories/reservations.repository';
import { resolveCalendarRange } from '../../reservations/domain/calendar-range';
import {
  isProofUnderReview,
  toLatestDepositSummary,
} from '../../reservations/domain/group-reservations-for-display';
import { resolveReservationAssessment } from '../../reservations/domain/reservation-assessment';
import { FindCalendarQueryDto } from './dto/find-calendar-query.dto';
import { toDepositVerificationView } from '../../deposits/domain/deposit-verification.view';

export const CALENDAR_MAX_RANGE_DAYS = 62;

@Injectable()
export class AdminCalendarService {
  constructor(
    private readonly reservationsRepository: ReservationsRepository,
  ) {}

  async findByDate(query: FindCalendarQueryDto) {
    const { dayStart, dayEnd } = resolveCalendarRange(
      query.date ? { date: query.date } : { from: query.from, to: query.to },
      CALENDAR_MAX_RANGE_DAYS,
    );

    const reservations = await this.reservationsRepository.findManyForCalendar(
      dayStart!,
      dayEnd!,
    );

    const now = new Date();
    return {
      date: query.date ?? null,
      from: query.date ?? query.from,
      to: query.date ?? query.to,

      reservations: reservations.map((reservation) => ({
        id: reservation.id,
        status: reservation.status,
        channel: reservation.channel,
        comboGroupId: reservation.comboGroupId,
        scheduledStart: reservation.scheduledStart,
        scheduledEnd: reservation.scheduledEnd,
        finalPrice: reservation.finalPrice.toString(),
        finalDurationMinutes: reservation.finalDurationMinutes,
        depositExpiresAt: reservation.depositExpiresAt,
        slotHeldUntil: reservation.slotHeldUntil,
        isGhost: isGhost(reservation, now),
        checkedInAt: reservation.checkedInAt,
        cancellationSource: reservation.cancellationSource,
        cancellationReason: reservation.cancellationReason,
        cancelledAt: reservation.cancelledAt,
        paymentRecorded: reservation.payment !== null,
        isProofUnderReview: isProofUnderReview(
          reservation.status,
          reservation.deposit,
        ),
        dependent: reservation.dependent
          ? { name: reservation.dependent.name }
          : null,
        client: {
          id: reservation.client.id,
          name: reservation.client.name,
          phone: reservation.client.phone,
        },
        treatment: {
          id: reservation.treatment.id,
          name: reservation.treatment.name,
        },
        assessment: resolveReservationAssessment(reservation),
        category: reservation.category,
        deposit: reservation.deposit[0]
          ? {
              id: reservation.deposit[0].id,
              status: reservation.deposit[0].status,
              coverage: reservation.deposit[0].coverage,
              imageUrl: reservation.deposit[0].imageUrl,
              amount:
                toLatestDepositSummary(reservation.deposit)?.amount ?? null,
              verification: toDepositVerificationView(
                reservation.deposit[0].verificationStatus,
                reservation.deposit[0].verificationData,
              ),
            }
          : null,
      })),
    };
  }
}
