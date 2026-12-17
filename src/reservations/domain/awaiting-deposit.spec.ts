import { ReservationStatus } from '@prisma/client';
import { acceptsProofByStatus, awaitingDepositWhere } from './awaiting-deposit';

const now = new Date('2026-12-18T10:00:00Z');
const future = new Date('2026-12-19T10:00:00Z');
const past = new Date('2026-12-17T10:00:00Z');

describe('acceptsProofByStatus', () => {
  it('acepta las que esperan abono por estado', () => {
    expect(
      acceptsProofByStatus(
        { status: ReservationStatus.PENDIENTE_DEPOSITO, scheduledStart: past },
        now,
      ),
    ).toBe(true);
  });

  it('acepta una confirmada que aún no empieza', () => {
    expect(
      acceptsProofByStatus(
        { status: ReservationStatus.CONFIRMADA, scheduledStart: future },
        now,
      ),
    ).toBe(true);
  });

  it('rechaza una confirmada que ya pasó y otros estados', () => {
    expect(
      acceptsProofByStatus(
        { status: ReservationStatus.CONFIRMADA, scheduledStart: past },
        now,
      ),
    ).toBe(false);
    expect(
      acceptsProofByStatus(
        { status: ReservationStatus.COMPLETADA, scheduledStart: future },
        now,
      ),
    ).toBe(false);
    expect(
      acceptsProofByStatus({ status: null, scheduledStart: null }, now),
    ).toBe(false);
  });
});

describe('awaitingDepositWhere', () => {
  it('incluye el estado anterior y la confirmada sin abono, crédito ni exención', () => {
    const where = awaitingDepositWhere(now);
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
