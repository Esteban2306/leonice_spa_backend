import { Injectable } from '@nestjs/common';
import { Prisma, Reservation } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { maxConcurrentInWindow } from '../domain/availability-calculator';
import { personKey } from '../domain/person-key';
import { isGhost } from '../domain/slot-holding';
import { AvailabilityRepository } from '../repositories/availability.repository';

/**
 * Una cita fantasma ya no ocupa cupo. Antes de confirmarla hay que ver si su
 * cupo sigue libre: si otra persona lo tomó, confirmarla sería sobrecupo.
 * Llamar siempre con los candados del cupo ya tomados (`lockSlots`).
 */
@Injectable()
export class GhostSlotService {
  constructor(
    private readonly availabilityRepository: AvailabilityRepository,
  ) {}

  async hasRoom(
    tx: Prisma.TransactionClient,
    reservation: Pick<
      Reservation,
      | 'id'
      | 'status'
      | 'slotHeldUntil'
      | 'categoryId'
      | 'clientId'
      | 'dependentId'
      | 'scheduledStart'
      | 'scheduledEnd'
    >,
    now: Date,
  ): Promise<boolean> {
    // Una cita que sigue apartando su cupo ya está contada: no se vuelve a revisar.
    if (!isGhost(reservation, now)) return true;
    const capacity = await this.availabilityRepository.getCapacityForCategory(
      reservation.categoryId,
      tx,
    );
    const held =
      await this.availabilityRepository.findHoldingIntervalsOverlapping(
        reservation.categoryId,
        reservation.scheduledStart,
        reservation.scheduledEnd,
        tx,
        reservation.id,
        now,
      );
    const person = personKey(reservation.clientId, reservation.dependentId);
    const others = held.filter((interval) => interval.personKey !== person);
    return (
      maxConcurrentInWindow(
        others,
        reservation.scheduledStart,
        reservation.scheduledEnd,
      ) < capacity
    );
  }

  async assertHasRoom(
    tx: Prisma.TransactionClient,
    reservation: Parameters<GhostSlotService['hasRoom']>[1],
    now: Date,
  ): Promise<void> {
    if (!(await this.hasRoom(tx, reservation, now))) {
      throw new AppException('RESERVATION_SLOT_TAKEN', {
        details: { reservationId: reservation.id },
      });
    }
  }
}
