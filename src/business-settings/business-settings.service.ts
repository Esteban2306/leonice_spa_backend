import { ReservationStatus } from '@prisma/client';
import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../infrastructure/database/prisma.service';
import { UpdateBusinessSettingsDto } from './dto/update-business-settings.dto';
import { EventBusService } from '../common/events/event.service';
import { EVENT_TYPES } from '../common/events/constants/event.types';
import { BUSINESS_DAY_NAMES, buildBotBusinessInfo } from './business-info';
import { SPECIAL_HOURS_HORIZON_DAYS } from './special-hours';
import { getCalendarDayKey } from '../reservations/domain/calendar-day-key';
import { toOverrideWindows } from '../reservations/repositories/operating-schedule.repository';

const SETTINGS_ID = 'default';
const DAY_NAMES = BUSINESS_DAY_NAMES;

function minutesToTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

@Injectable()
export class BusinessSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
  ) {}

  async get() {
    const settings = await this.prisma.client.businessSettings.findUnique({
      where: { id: SETTINGS_ID },
    });
    return (
      settings ?? {
        id: SETTINGS_ID,
        depositAmount: null,
        depositInstructions: null,
        productPaymentInstructions: null,
        productDeliveryInfo: null,
        depositPolicy: null,
        cancellationPolicy: null,
        address: null,
        additionalInfo: null,
        assessmentOffer: null,
        ownerContactPhone: null,
        nailsContactPhone: null,
        lashBrowContactPhone: null,
        depositReminderEnabled: true,
        leadFollowUpEnabled: false,
        depositApprovalRequired: true,
        autoCompleteEnabled: false,
        slotHoldEnabled: false,
        slotHoldHours: 12,
        pendingCancelHours: 36,
        maxPendingPerClient: null,
        updatedByUserId: null,
        updatedAt: null,
      }
    );
  }

  async update(dto: UpdateBusinessSettingsDto, userId?: string) {
    const data = { ...dto, updatedByUserId: userId ?? null };
    const saved = await this.prisma.client.$transaction(async (tx) => {
      const previous = await tx.businessSettings.findUnique({
        where: { id: SETTINGS_ID },
        select: {
          slotHoldEnabled: true,
          slotHoldHours: true,
          pendingCancelHours: true,
        },
      });
      const holdHours = dto.slotHoldHours ?? previous?.slotHoldHours ?? 12;
      const cancelHours =
        dto.pendingCancelHours ?? previous?.pendingCancelHours ?? 36;
      if (cancelHours <= holdHours) {
        throw new BadRequestException(
          'Las horas totales para enviar el comprobante deben ser mayores que las horas que se aparta el cupo.',
        );
      }
      const row = await tx.businessSettings.upsert({
        where: { id: SETTINGS_ID },
        create: { id: SETTINGS_ID, ...data },
        update: data,
      });
      if (previous?.slotHoldEnabled && dto.slotHoldEnabled === false) {
        // Al apagar el cupo con tiempo, las pendientes que tenían reloj vuelven
        // a ocupar su cupo sin plazo, como antes. Las que no tenían reloj no se tocan.
        await tx.reservation.updateMany({
          where: {
            status: ReservationStatus.PENDIENTE_DEPOSITO,
            depositClockStartedAt: { not: null },
          },
          data: {
            depositExpiresAt: null,
            depositClockStartedAt: null,
            slotHeldUntil: null,
          },
        });
      }
      return row;
    });
    this.eventBus.publish(EVENT_TYPES.BUSINESS_INFO_CHANGED, {
      source: 'settings',
    });
    return saved;
  }

  async publicHours() {
    const windows = await this.prisma.client.operatingWindow.findMany({
      orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }],
      select: { dayOfWeek: true, startMinute: true, endMinute: true },
    });
    return {
      timeZone: 'America/Bogota',
      days: DAY_NAMES.map((_, dayOfWeek) => ({
        dayOfWeek,
        windows: windows
          .filter((w) => w.dayOfWeek === dayOfWeek)
          .map((w) => ({
            opens: minutesToTime(w.startMinute),
            closes: minutesToTime(w.endMinute),
          })),
      })),
    };
  }

  /**
   * Lo que el bot necesita para informar sin inventar: datos de pago del
   * anticipo, políticas y horario semanal en texto legible (Bogotá).
   * Montos en miles de COP, como el resto de la API.
   */
  async forBot() {
    const now = new Date();
    const today = getCalendarDayKey(now);
    const horizon = new Date(`${today}T00:00:00.000Z`);
    horizon.setUTCDate(horizon.getUTCDate() + SPECIAL_HOURS_HORIZON_DAYS);
    const [settings, windows, events, overrides] = await Promise.all([
      this.get(),
      this.prisma.client.operatingWindow.findMany({
        orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }],
      }),
      this.prisma.client.promoEvent.findMany({
        where: { isActive: true, startsAt: { lte: now }, endsAt: { gte: now } },
        orderBy: { endsAt: 'asc' },
        select: { name: true, description: true, prizes: true, endsAt: true },
      }),
      this.prisma.client.scheduleDayOverride.findMany({
        where: {
          date: { gte: new Date(`${today}T00:00:00.000Z`), lte: horizon },
        },
        orderBy: { date: 'asc' },
        select: { date: true, windows: true, startMinutes: true, reason: true },
      }),
    ]);
    return buildBotBusinessInfo(
      settings,
      windows,
      events,
      overrides.map((row) => ({
        dayKey: row.date.toISOString().slice(0, 10),
        windows: toOverrideWindows(row.windows),
        startMinutes: row.startMinutes,
        reason: row.reason,
      })),
    );
  }
}
