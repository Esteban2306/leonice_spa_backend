import { Injectable, Logger } from '@nestjs/common';
import { ReservationStatus } from '@prisma/client';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { ReservationsRepository } from '../repositories/reservations.repository';
import { EventBusService } from '../../common/events/event.service';
import { EVENT_TYPES } from '../../common/events/constants/event.types';
import {
  AUTO_COMPLETE_GRACE_MS,
  AUTO_COMPLETE_SWEEP_BATCH_SIZE,
} from '../domain/reservation-timing.constants';

/**
 * Cierra sola una cita que ya tuvo check-in cuando pasó su hora de fin más un
 * margen. Solo cambia el estado: el cobro (efectivo/transferencia, Siigo) lo
 * registra la administradora después, así un cierre automático nunca inventa
 * un ingreso.
 */
@Injectable()
export class AutoCompleteReservationOrchestrator {
  private readonly logger = new Logger(
    AutoCompleteReservationOrchestrator.name,
  );

  constructor(
    private readonly prisma: PrismaService,
    private readonly repository: ReservationsRepository,
    private readonly eventBus: EventBusService,
  ) {}

  async isEnabled(): Promise<boolean> {
    const settings = await this.prisma.client.businessSettings.findUnique({
      where: { id: 'default' },
      select: { autoCompleteEnabled: true },
    });
    return settings?.autoCompleteEnabled ?? false;
  }

  /** Devuelve cuántas citas cerró. Sin el interruptor encendido no toca nada. */
  async sweep(now: Date = new Date()): Promise<number> {
    if (!(await this.isEnabled())) return 0;

    const ids = await this.repository.findOverdueInProgressIds(
      new Date(now.getTime() - AUTO_COMPLETE_GRACE_MS),
      AUTO_COMPLETE_SWEEP_BATCH_SIZE,
    );
    let completed = 0;
    for (const id of ids) {
      try {
        if (await this.complete(id, now)) completed += 1;
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(
          `Cierre automático: no se pudo cerrar ${id}: ${message}`,
        );
      }
    }
    if (completed > 0) {
      this.logger.log(`Cierre automático: ${completed} cita(s) completada(s)`);
    }
    return completed;
  }

  private async complete(id: string, now: Date): Promise<boolean> {
    const applied = await this.repository.updateStatusIfCurrent(
      id,
      ReservationStatus.CITA_EN_CURSO,
      { status: ReservationStatus.COMPLETADA, completedAt: now },
    );
    if (!applied) return false;

    const updated = await this.repository.findById(id);
    if (!updated) return false;

    this.eventBus.publish(EVENT_TYPES.RESERVATION_COMPLETED, {
      reservationId: updated.id,
      clientId: updated.clientId,
      treatmentId: updated.treatmentId,
      categoryId: updated.categoryId,
    });
    return true;
  }
}
