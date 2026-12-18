import { PendingDepositLookupService } from './pending-deposit-lookup.service';

const NOW = new Date('2026-11-23T15:00:00.000Z');

const reservation = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  treatment: { name: 'Alisado' },
  createdAt: new Date('2026-11-23T14:00:00.000Z'),
  scheduledStart: new Date('2026-11-28T12:00:00.000Z'),
  depositExpiresAt: new Date('2026-11-23T17:00:00.000Z'),
  finalPrice: { toString: () => '250' },
  ...overrides,
});

function build(pending: unknown[], released: unknown = null) {
  const prisma = {
    client: {
      reservation: {
        findMany: jest.fn().mockResolvedValue(pending),
        findFirst: jest.fn().mockResolvedValue(released),
      },
    },
  };
  const service = new PendingDepositLookupService(
    {
      findByPhone: jest.fn().mockResolvedValue({ id: 'c1', name: 'Laura' }),
    } as never,
    prisma as never,
  );
  return { service, prisma };
}

describe('anticipos pendientes de la clienta', () => {
  it('el abono es para la cita más reciente que espera anticipo, con su día y su plazo en hora de Bogotá', async () => {
    const { service, prisma } = build([
      reservation('reciente'),
      reservation('anterior'),
    ]);
    const out = await service.findCandidates('+573001112233', NOW);
    expect(prisma.client.reservation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [
          { createdAt: 'desc' },
          { scheduledStart: 'asc' },
          { id: 'asc' },
        ],
      }),
    );
    expect(out.candidates[0]).toMatchObject({
      reservationId: 'reciente',
      forThisDeposit: true,
      appointment: expect.stringContaining('28 de noviembre') as unknown,
    });
    expect(out.candidates[1].forThisDeposit).toBe(false);
    expect(out.releasedForMissingDeposit).toBeNull();
  });

  it('sin citas pendientes cuenta cuál se liberó por falta de anticipo', async () => {
    const { service } = build(
      [],
      reservation('liberada', {
        cancelledAt: new Date('2026-11-22T18:00:00.000Z'),
      }),
    );
    const out = await service.findCandidates('+573001112233', NOW);
    expect(out.releasedForMissingDeposit).toMatchObject({
      reservationId: 'liberada',
      treatmentName: 'Alisado',
    });
  });

  it('un comprobante sin cita indicada va a la cita más reciente, aunque haya varias', async () => {
    const { service } = build([reservation('reciente'), reservation('vieja')]);
    await expect(service.resolveSingle('+573001112233')).resolves.toBe(
      'reciente',
    );
  });

  it('marca las citas agendadas juntas y deja aparte las de otra conversación', async () => {
    const { service } = build([
      reservation('nueva'),
      reservation('juntas', {
        createdAt: new Date('2026-11-23T13:30:00.000Z'),
      }),
      reservation('de-otro-dia', {
        createdAt: new Date('2026-11-20T10:00:00.000Z'),
      }),
    ]);
    const out = await service.findCandidates('+573001112233', NOW);
    expect(
      out.candidates.map((c) => [c.reservationId, c.bookedTogether]),
    ).toEqual([
      ['nueva', true],
      ['juntas', true],
      ['de-otro-dia', false],
    ]);
  });
});
