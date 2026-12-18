import { ReservationStatus } from '@prisma/client';
import {
  computeDepositDeadlines,
  holdsCapacitySql,
  holdsCapacityWhere,
  isGhost,
} from './slot-holding';

const H = 3_600_000;
const clock = new Date('2026-12-20T10:00:00Z');
const settings = { slotHoldHours: 12, pendingCancelHours: 36 };

describe('computeDepositDeadlines', () => {
  it('aparta el cupo 12 h y cancela a las 36 h', () => {
    const start = new Date(clock.getTime() + 5 * 24 * H);
    const d = computeDepositDeadlines(clock, start, settings);
    expect(d.slotHeldUntil?.getTime()).toBe(clock.getTime() + 12 * H);
    expect(d.depositExpiresAt.getTime()).toBe(clock.getTime() + 36 * H);
    expect(d.depositClockStartedAt).toBe(clock);
  });

  it('una cita que empieza antes de las 12 h nunca es fantasma', () => {
    const start = new Date(clock.getTime() + 6 * H);
    expect(
      computeDepositDeadlines(clock, start, settings).slotHeldUntil,
    ).toBeNull();
  });

  it('el plazo total nunca pasa de la hora de la cita', () => {
    const clock = new Date('2026-12-01T10:00:00.000Z');
    const start = new Date('2026-12-02T01:00:00.000Z'); // 15 h después
    const out = computeDepositDeadlines(clock, start, settings);
    expect(out.depositExpiresAt).toEqual(start);
    expect(out.slotHeldUntil).toEqual(new Date('2026-12-01T22:00:00.000Z'));
  });

  it('respeta las horas configuradas', () => {
    const start = new Date(clock.getTime() + 10 * 24 * H);
    const d = computeDepositDeadlines(clock, start, {
      slotHoldHours: 2,
      pendingCancelHours: 5,
    });
    expect(d.slotHeldUntil?.getTime()).toBe(clock.getTime() + 2 * H);
    expect(d.depositExpiresAt.getTime()).toBe(clock.getTime() + 5 * H);
  });
});

describe('isGhost', () => {
  const held = new Date(clock.getTime() + 12 * H);

  it('es fantasma desde la hora exacta en que termina el cupo', () => {
    const r = {
      status: ReservationStatus.PENDIENTE_DEPOSITO,
      slotHeldUntil: held,
    };
    expect(isGhost(r, new Date(held.getTime() - 1))).toBe(false);
    expect(isGhost(r, held)).toBe(true);
  });

  it('sin plazo, o en otro estado, nunca es fantasma', () => {
    const now = new Date(held.getTime() + 99 * H);
    expect(
      isGhost(
        { status: ReservationStatus.PENDIENTE_DEPOSITO, slotHeldUntil: null },
        now,
      ),
    ).toBe(false);
    expect(
      isGhost(
        { status: ReservationStatus.CONFIRMADA, slotHeldUntil: held },
        now,
      ),
    ).toBe(false);
  });
});

describe('predicados de cupo', () => {
  it('el filtro de Prisma conserva las filas con plazo nulo (sin NOT)', () => {
    const where = holdsCapacityWhere(clock);
    expect(where).toEqual({
      OR: [
        { status: { not: ReservationStatus.PENDIENTE_DEPOSITO } },
        { slotHeldUntil: null },
        { slotHeldUntil: { gt: clock } },
      ],
    });
  });

  it('el SQL incluye el caso nulo y el alias', () => {
    const sql = holdsCapacitySql(clock, 'r');
    expect(sql.text).toContain("r.status::text <> 'PENDIENTE_DEPOSITO'");
    expect(sql.text).toContain('r.slot_held_until IS NULL');
    expect(sql.values).toContain(clock);
  });
});
