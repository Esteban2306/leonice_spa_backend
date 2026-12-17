import { ReservationStatus } from '@prisma/client';
import { acceptsProofByStatus, awaitingDepositWhere } from './awaiting-deposit';

const now = new Date('2026-12-18T10:00:00Z');
const future = new Date('2026-12-19T10:00:00Z');
const past = new Date('2026-12-17T10:00:00Z');

describe('acceptsProofByStatus', () => {
  it('acepta las que esperan abono por estado, con cualquier ajuste', () => {
    for (const approvalRequired of [true, false]) {
      expect(
        acceptsProofByStatus(
          {
            status: ReservationStatus.PENDIENTE_DEPOSITO,
            scheduledStart: past,
          },
          approvalRequired,
          now,
        ),
      ).toBe(true);
    }
  });

  it('con la aprobación requerida una cita confirmada NO recibe comprobante (comportamiento anterior)', () => {
    expect(
      acceptsProofByStatus(
        { status: ReservationStatus.CONFIRMADA, scheduledStart: future },
        true,
        now,
      ),
    ).toBe(false);
  });

  it('sin aprobación requerida acepta una confirmada que aún no empieza', () => {
    expect(
      acceptsProofByStatus(
        { status: ReservationStatus.CONFIRMADA, scheduledStart: future },
        false,
        now,
      ),
    ).toBe(true);
  });

  it('rechaza una confirmada que ya pasó y otros estados', () => {
    expect(
      acceptsProofByStatus(
        { status: ReservationStatus.CONFIRMADA, scheduledStart: past },
        false,
        now,
      ),
    ).toBe(false);
    expect(
      acceptsProofByStatus(
        { status: ReservationStatus.COMPLETADA, scheduledStart: future },
        false,
        now,
      ),
    ).toBe(false);
    expect(
      acceptsProofByStatus({ status: null, scheduledStart: null }, false, now),
    ).toBe(false);
  });
});

describe('awaitingDepositWhere', () => {
  it('con la aprobación requerida solo cuenta PENDIENTE_DEPOSITO', () => {
    expect(awaitingDepositWhere(now, true)).toEqual({
      status: ReservationStatus.PENDIENTE_DEPOSITO,
    });
    expect(awaitingDepositWhere(now)).toEqual({
      status: ReservationStatus.PENDIENTE_DEPOSITO,
    });
  });

  it('sin aprobación requerida suma la confirmada sin abono, crédito ni exención', () => {
    const where = awaitingDepositWhere(now, false);
    expect(where.OR).toHaveLength(2);
    expect(where.OR?.[1]).toMatchObject({
      status: ReservationStatus.CONFIRMADA,
      scheduledStart: { gt: now },
      coveredByDepositId: null,
      appliedDeposits: { none: {} },
      client: { depositExempt: false },
    });
  });
});
