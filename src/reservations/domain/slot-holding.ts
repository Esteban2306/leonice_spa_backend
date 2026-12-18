import { Prisma, ReservationStatus } from '@prisma/client';

const HOUR_MS = 3_600_000;

export interface SlotHoldSettings {
  slotHoldHours: number;
  pendingCancelHours: number;
}

export const DEFAULT_SLOT_HOLD_SETTINGS: SlotHoldSettings = {
  slotHoldHours: 12,
  pendingCancelHours: 36,
};

export interface DepositDeadlines {
  depositClockStartedAt: Date;
  /** Fin del cupo apartado; nulo si la cita empieza antes (nunca es fantasma). */
  slotHeldUntil: Date | null;
  /** Fin del plazo total (o la hora de la cita, si es antes): sin comprobante, se cancela. */
  depositExpiresAt: Date;
}

/**
 * Plazos de una cita pendiente de abono a partir de la hora en que se agendó.
 * El cupo no se corta en la hora de inicio: una cita que empieza antes de que
 * pasen las horas del cupo nunca se vuelve fantasma (si no, al empezar
 * liberaría el cupo en pleno servicio).
 */
export function computeDepositDeadlines(
  clock: Date,
  scheduledStart: Date,
  settings: SlotHoldSettings,
): DepositDeadlines {
  const heldUntil = new Date(
    clock.getTime() + settings.slotHoldHours * HOUR_MS,
  );
  return {
    depositClockStartedAt: clock,
    slotHeldUntil:
      heldUntil.getTime() < scheduledStart.getTime() ? heldUntil : null,
    // Sin comprobante, la cita se cancela a más tardar cuando empieza.
    depositExpiresAt: new Date(
      Math.min(
        clock.getTime() + settings.pendingCancelHours * HOUR_MS,
        scheduledStart.getTime(),
      ),
    ),
  };
}

/** Una cita pendiente de abono cuyo cupo ya se liberó: se ve, pero no ocupa lugar. */
export function isGhost(
  reservation: {
    status: ReservationStatus;
    slotHeldUntil?: Date | null;
  },
  now: Date,
): boolean {
  return (
    reservation.status === ReservationStatus.PENDIENTE_DEPOSITO &&
    !!reservation.slotHeldUntil &&
    reservation.slotHeldUntil.getTime() <= now.getTime()
  );
}

/**
 * Filtro de Prisma: ¿la cita ocupa cupo? Explícito con OR para que las filas
 * con `slotHeldUntil` nulo (la gran mayoría) nunca se pierdan por la lógica de
 * tres valores de SQL.
 */
export function holdsCapacityWhere(now: Date): Prisma.ReservationWhereInput {
  return {
    OR: [
      { status: { not: ReservationStatus.PENDIENTE_DEPOSITO } },
      { slotHeldUntil: null },
      { slotHeldUntil: { gt: now } },
    ],
  };
}

/** Lo mismo en SQL crudo. `alias` es una constante del código, no entrada de usuario. */
export function holdsCapacitySql(now: Date, alias = ''): Prisma.Sql {
  const prefix = alias ? `${alias}.` : '';
  const status = Prisma.raw(`${prefix}status`);
  const held = Prisma.raw(`${prefix}slot_held_until`);
  return Prisma.sql`(${status}::text <> 'PENDIENTE_DEPOSITO' OR ${held} IS NULL OR ${held} > ${now})`;
}
