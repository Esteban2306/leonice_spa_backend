import {
  DepositCoverage,
  DepositRecord,
  DepositStatus,
  Reservation,
  ReservationStatus,
} from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AvailabilityRepository } from '../../reservations/repositories/availability.repository';
import { GhostSlotService } from '../../reservations/service/ghost-slot.service';
import { ConfirmDepositOrchestrator } from '../../reservations/orchestrators/confirm-deposit.orchestrator';
import { ReservationsRepository } from '../../reservations/repositories/reservations.repository';
import { DepositCreditService } from '../../reservations/service/deposit-credit.service';
import { DepositsRepository } from '../repositories/deposits.repositories';
import {
  ApproveDepositCommand,
  ApproveDepositOrchestrator,
} from './approve-deposit.orchestrator';

const reservation = (
  id: string,
  status: ReservationStatus = ReservationStatus.PENDIENTE_DEPOSITO,
  overrides: Partial<Reservation> = {},
): Reservation =>
  ({
    id,
    status,
    clientId: 'c1',
    categoryId: 'cat',
    comboGroupId: null,
    scheduledStart: new Date('2026-12-09T13:00:00Z'),
    ...overrides,
  }) as Reservation;

const deposit = (id: string, status: DepositStatus): DepositRecord =>
  ({ id, status }) as DepositRecord;

interface FixtureOptions {
  anchor: Reservation;
  group?: Reservation[];
  creditCovered?: string[];
  latestByReservation?: Record<string, DepositRecord | null>;
  markIfPendingResult?: boolean;
  /** Otras citas pendientes de la misma clienta (para el abono compartido). */
  pending?: Reservation[];
  /** Citas fantasma cuyo cupo ya lo tomó otra persona. */
  noRoomFor?: string[];
}

const buildFixture = (options: FixtureOptions) => {
  const calls = {
    confirmed: [] as string[],
    created: [] as Array<{ reservationId: string; amount: number }>,
    markIfPending: [] as Array<{ id: string; amount: number }>,
    covered: [] as Array<{ ids: readonly string[]; depositId: string }>,
    afterConfirmed: [] as string[],
    copies: [] as Array<{ reservationId: string; amount: number }>,
    roomChecks: [] as string[],
    order: [] as string[],
  };
  const credit = new Set(options.creditCovered ?? []);

  const prisma = {
    client: { $transaction: (fn: (tx: unknown) => unknown) => fn({}) },
  };
  const repository = {
    findLatestByReservationId: (id: string) =>
      Promise.resolve(options.latestByReservation?.[id] ?? null),
    createConfirmedWithoutProof: (
      reservationId: string,
      _admin: string,
      _coverage: DepositCoverage,
      amount: number,
    ) => {
      calls.created.push({ reservationId, amount });
      return Promise.resolve(deposit(`new-${reservationId}`, 'CONFIRMADO'));
    },
    createConfirmedCopy: (
      _source: unknown,
      reservationId: string,
      _admin: string | null,
      _coverage: DepositCoverage,
      amount: number,
    ) => {
      calls.copies.push({ reservationId, amount });
      return Promise.resolve(deposit(`copy-${reservationId}`, 'CONFIRMADO'));
    },
    findById: (id: string) => Promise.resolve(deposit(id, 'CONFIRMADO')),
    markConfirmedIfPending: (
      id: string,
      _admin: string,
      _coverage: DepositCoverage,
      amount: number,
    ) => {
      calls.markIfPending.push({ id, amount });
      return Promise.resolve(options.markIfPendingResult ?? true);
    },
  };
  const reservationsRepository = {
    findById: (id: string) =>
      Promise.resolve(
        [options.anchor, ...(options.pending ?? [])].find((r) => r.id === id) ??
          options.anchor,
      ),
    findPendingForTransfer: () =>
      Promise.resolve([options.anchor, ...(options.pending ?? [])]),
    findByClientAndDayWithStatus: () =>
      Promise.resolve(options.group ?? [options.anchor]),
    setCoveredByDeposit: (ids: readonly string[], depositId: string) => {
      calls.covered.push({ ids, depositId });
      return Promise.resolve();
    },
  };
  const confirmDeposit = {
    confirmStatus: (id: string) => {
      calls.confirmed.push(id);
      calls.order.push(`confirm:${id}`);
      return Promise.resolve(reservation(id, ReservationStatus.CONFIRMADA));
    },
    afterConfirmed: (r: Reservation) => {
      calls.afterConfirmed.push(r.id);
      return Promise.resolve();
    },
  };
  const depositCredit = {
    isCoveredByCredit: (r: { id: string }) => Promise.resolve(credit.has(r.id)),
  };

  const noRoom = new Set(options.noRoomFor ?? []);
  const availabilityRepository = { lockSlots: () => Promise.resolve() };
  const ghostSlot = {
    hasRoom: (_tx: unknown, r: { id: string }) => {
      calls.roomChecks.push(r.id);
      calls.order.push(`room:${r.id}`);
      return Promise.resolve(!noRoom.has(r.id));
    },
    assertHasRoom: (_tx: unknown, r: { id: string }) => {
      calls.roomChecks.push(r.id);
      return noRoom.has(r.id)
        ? Promise.reject(new AppException('RESERVATION_SLOT_TAKEN'))
        : Promise.resolve();
    },
  };

  const orchestrator = new ApproveDepositOrchestrator(
    prisma as unknown as PrismaService,
    repository as unknown as DepositsRepository,
    reservationsRepository as unknown as ReservationsRepository,
    confirmDeposit as unknown as ConfirmDepositOrchestrator,
    depositCredit as unknown as DepositCreditService,
    availabilityRepository as unknown as AvailabilityRepository,
    ghostSlot as unknown as GhostSlotService,
  );
  return { orchestrator, calls };
};

const command = (
  overrides: Partial<ApproveDepositCommand> = {},
): ApproveDepositCommand => ({
  reservationId: 'a',
  adminUserId: 'admin',
  coverage: DepositCoverage.ANTICIPO,
  amount: 35,
  ...overrides,
});

const expectCode = async (promise: Promise<unknown>, code: string) => {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AppException);
  expect((error as AppException).code).toBe(code);
};

describe('ApproveDepositOrchestrator', () => {
  describe('reserva esperando depósito', () => {
    it('confirma y registra el monto real del comprobante pendiente', async () => {
      const { orchestrator, calls } = buildFixture({
        anchor: reservation('a'),
        latestByReservation: { a: deposit('d1', 'PENDIENTE') },
      });

      const result = await orchestrator.execute(command({ amount: 15 }));

      expect(result).toEqual({
        approvedReservationIds: ['a'],
        depositId: 'd1',
      });
      expect(calls.markIfPending).toEqual([{ id: 'd1', amount: 15 }]);
      expect(calls.afterConfirmed).toEqual(['a']);
    });

    it('si otro proceso procesó el comprobante pendiente responde DEPOSIT_CONCURRENT_CHANGE y no completa la aprobación', async () => {
      const { orchestrator, calls } = buildFixture({
        anchor: reservation('a'),
        latestByReservation: { a: deposit('d1', 'PENDIENTE') },
        markIfPendingResult: false,
      });

      await expectCode(
        orchestrator.execute(command({ amount: 15 })),
        'DEPOSIT_CONCURRENT_CHANGE',
      );
      expect(calls.afterConfirmed).toEqual([]);
    });

    it('acepta un monto menor al adelanto mínimo (decide el admin)', async () => {
      const { orchestrator, calls } = buildFixture({
        anchor: reservation('a'),
      });

      await orchestrator.execute(command({ amount: 5 }));

      expect(calls.created).toEqual([{ reservationId: 'a', amount: 5 }]);
    });

    it('sin comprobante y sin monto confirma la cita sin registrar dinero', async () => {
      const { orchestrator, calls } = buildFixture({
        anchor: reservation('a'),
      });

      const result = await orchestrator.execute(command({ amount: undefined }));

      expect(result.depositId).toBeNull();
      expect(calls.confirmed).toEqual(['a']);
      expect(calls.created).toEqual([]);
    });

    it('con comprobante pendiente exige el monto verificado', async () => {
      const { orchestrator } = buildFixture({
        anchor: reservation('a'),
        latestByReservation: { a: deposit('d1', 'PENDIENTE') },
      });

      await expectCode(
        orchestrator.execute(command({ amount: undefined })),
        'DEPOSIT_AMOUNT_REQUIRED',
      );
    });

    it('grupo: un solo depósito en el ancla y las demás filas cubiertas por él', async () => {
      const { orchestrator, calls } = buildFixture({
        anchor: reservation('a'),
        group: [reservation('b'), reservation('a'), reservation('c')],
        latestByReservation: { a: deposit('d1', 'PENDIENTE') },
      });

      const result = await orchestrator.execute(command({ amount: 60 }));

      expect(result.approvedReservationIds).toEqual(['b', 'a', 'c']);
      expect(calls.markIfPending).toEqual([{ id: 'd1', amount: 60 }]);
      expect(calls.created).toEqual([]);
      expect(calls.covered).toEqual([{ ids: ['b', 'c'], depositId: 'd1' }]);
    });

    it('SINGLE no toca las demás filas del día', async () => {
      const { orchestrator, calls } = buildFixture({
        anchor: reservation('a'),
        group: [reservation('a'), reservation('b')],
      });

      await orchestrator.execute(command({ scope: 'SINGLE' }));

      expect(calls.confirmed).toEqual(['a']);
      expect(calls.covered).toEqual([{ ids: [], depositId: 'new-a' }]);
    });

    it('si el ancla tiene crédito, paga la primera fila sin crédito', async () => {
      const { orchestrator, calls } = buildFixture({
        anchor: reservation('a'),
        group: [reservation('a'), reservation('b'), reservation('c')],
        creditCovered: ['a'],
      });

      await orchestrator.execute(command({ amount: 40 }));

      expect(calls.created).toEqual([{ reservationId: 'b', amount: 40 }]);
      expect(calls.covered).toEqual([{ ids: ['c'], depositId: 'new-b' }]);
    });

    it('todo cubierto por crédito: confirma sin pedir monto ni crear depósito', async () => {
      const { orchestrator, calls } = buildFixture({
        anchor: reservation('a'),
        creditCovered: ['a'],
      });

      const result = await orchestrator.execute(command({ amount: undefined }));

      expect(result).toEqual({
        approvedReservationIds: ['a'],
        depositId: null,
      });
      expect(calls.created).toEqual([]);
      expect(calls.markIfPending).toEqual([]);
    });
  });

  describe('reserva en otro estado (el comprobante se aprueba igual)', () => {
    it.each([
      ReservationStatus.CANCELADA,
      ReservationStatus.NO_SHOW,
      ReservationStatus.CONFIRMADA,
    ])(
      '%s: confirma solo el depósito, sin tocar la reserva',
      async (status) => {
        const { orchestrator, calls } = buildFixture({
          anchor: reservation('a', status),
          latestByReservation: { a: deposit('d1', 'PENDIENTE') },
        });

        const result = await orchestrator.execute(command({ amount: 20 }));

        expect(result).toEqual({ approvedReservationIds: [], depositId: 'd1' });
        expect(calls.markIfPending).toEqual([{ id: 'd1', amount: 20 }]);
        expect(calls.confirmed).toEqual([]);
        expect(calls.afterConfirmed).toEqual([]);
      },
    );

    it('sin comprobante pendiente → DEPOSIT_NOT_PENDING', async () => {
      const { orchestrator } = buildFixture({
        anchor: reservation('a', ReservationStatus.CANCELADA),
        latestByReservation: { a: deposit('d1', 'RECHAZADO') },
      });

      await expectCode(orchestrator.execute(command()), 'DEPOSIT_NOT_PENDING');
    });

    it('exige el monto', async () => {
      const { orchestrator } = buildFixture({
        anchor: reservation('a', ReservationStatus.CANCELADA),
        latestByReservation: { a: deposit('d1', 'PENDIENTE') },
      });

      await expectCode(
        orchestrator.execute(command({ amount: undefined })),
        'DEPOSIT_AMOUNT_REQUIRED',
      );
    });

    it('si otro proceso lo cambió antes → DEPOSIT_CONCURRENT_CHANGE', async () => {
      const { orchestrator } = buildFixture({
        anchor: reservation('a', ReservationStatus.CANCELADA),
        latestByReservation: { a: deposit('d1', 'PENDIENTE') },
        markIfPendingResult: false,
      });

      await expectCode(
        orchestrator.execute(command()),
        'DEPOSIT_CONCURRENT_CHANGE',
      );
    });
  });
});

describe('ApproveDepositOrchestrator - abono compartido y fantasmas', () => {
  const proof = (id: string): DepositRecord =>
    ({
      id,
      status: 'PENDIENTE',
      imageUrl: 'https://img',
      imageCloudinaryId: 'p',
      verificationStatus: 'VERIFIED',
      verificationData: {},
    }) as unknown as DepositRecord;

  const other = (id: string, day: number, extra: Partial<Reservation> = {}) =>
    reservation(id, ReservationStatus.PENDIENTE_DEPOSITO, {
      scheduledStart: new Date(`2026-12-${day}T13:00:00Z`),
      ...extra,
    });

  it('200 pagan dos citas de días distintos: cada una con su abono de 100', async () => {
    const { orchestrator, calls } = buildFixture({
      anchor: other('a', 20),
      pending: [other('b', 22)],
      latestByReservation: { a: proof('dep-a') },
    });
    const result = await orchestrator.executeTransfer({
      reservationId: 'a',
      amount: 200,
      minimum: 35,
    });
    expect(calls.markIfPending).toEqual([{ id: 'dep-a', amount: 100 }]);
    expect(calls.copies).toEqual([{ reservationId: 'b', amount: 100 }]);
    expect(calls.confirmed).toEqual(['a', 'b']);
    expect(calls.covered).toEqual([
      { ids: [], depositId: 'dep-a' },
      { ids: [], depositId: 'copy-b' },
    ]);
    expect(result.approvedReservationIds).toEqual(['a', 'b']);
    expect(calls.afterConfirmed).toEqual(['a', 'b']);
  });

  it('con el monto de una sola cita, las demás siguen pendientes', async () => {
    const { orchestrator, calls } = buildFixture({
      anchor: other('a', 20),
      pending: [other('b', 22), other('c', 23)],
      latestByReservation: { a: proof('dep-a') },
    });
    await orchestrator.executeTransfer({
      reservationId: 'a',
      amount: 40,
      minimum: 35,
    });
    expect(calls.confirmed).toEqual(['a']);
    expect(calls.copies).toEqual([]);
    expect(calls.markIfPending).toEqual([{ id: 'dep-a', amount: 40 }]);
  });

  it('paga primero la cita del comprobante y luego las más próximas', async () => {
    const { orchestrator, calls } = buildFixture({
      anchor: other('far', 28),
      pending: [other('late', 27), other('soon', 21)],
      latestByReservation: { far: proof('dep-far') },
    });
    await orchestrator.executeTransfer({
      reservationId: 'far',
      amount: 70,
      minimum: 35,
    });
    expect(calls.confirmed).toEqual(['far', 'soon']);
  });

  it('una combinación cuenta como una sola cita y sus miembros quedan cubiertos', async () => {
    const { orchestrator, calls } = buildFixture({
      anchor: other('a', 20, { comboGroupId: 'g1' }),
      pending: [other('a2', 20, { comboGroupId: 'g1' }), other('b', 22)],
      latestByReservation: { a: proof('dep-a') },
    });
    await orchestrator.executeTransfer({
      reservationId: 'a',
      amount: 70,
      minimum: 35,
    });
    expect(calls.confirmed).toEqual(['a', 'a2', 'b']);
    expect(calls.covered[0]).toEqual({ ids: ['a2'], depositId: 'dep-a' });
    expect(calls.copies).toEqual([{ reservationId: 'b', amount: 35 }]);
  });

  it('salta una cita fantasma cuyo cupo ya no está y paga la siguiente', async () => {
    const { orchestrator, calls } = buildFixture({
      anchor: other('a', 20),
      pending: [other('ghost', 21), other('b', 22)],
      noRoomFor: ['ghost'],
      latestByReservation: { a: proof('dep-a') },
    });
    await orchestrator.executeTransfer({
      reservationId: 'a',
      amount: 70,
      minimum: 35,
    });
    expect(calls.confirmed).toEqual(['a', 'b']);
  });

  it('si la cita del comprobante es fantasma sin cupo, no confirma nada', async () => {
    const { orchestrator, calls } = buildFixture({
      anchor: other('a', 20),
      pending: [other('b', 22)],
      noRoomFor: ['a'],
      latestByReservation: { a: proof('dep-a') },
    });
    await expectCode(
      orchestrator.executeTransfer({
        reservationId: 'a',
        amount: 200,
        minimum: 35,
      }),
      'RESERVATION_SLOT_TAKEN',
    );
    expect(calls.confirmed).toEqual([]);
    expect(calls.markIfPending).toEqual([]);
  });

  it('exige un comprobante pendiente', async () => {
    const { orchestrator } = buildFixture({ anchor: other('a', 20) });
    await expectCode(
      orchestrator.executeTransfer({
        reservationId: 'a',
        amount: 200,
        minimum: 35,
      }),
      'DEPOSIT_NOT_PENDING',
    );
  });

  it('aprobar a mano una fantasma sin cupo falla; con force confirma', async () => {
    const fixture = buildFixture({
      anchor: other('a', 20),
      noRoomFor: ['a'],
    });
    await expectCode(
      fixture.orchestrator.execute(command({ amount: 35 })),
      'RESERVATION_SLOT_TAKEN',
    );
    expect(fixture.calls.confirmed).toEqual([]);

    const forced = buildFixture({ anchor: other('a', 20), noRoomFor: ['a'] });
    await forced.orchestrator.execute(command({ amount: 35, force: true }));
    expect(forced.calls.confirmed).toEqual(['a']);
    expect(forced.calls.roomChecks).toEqual([]);
  });

  it('confirma cada cita antes de revisar el cupo de la siguiente (dos fantasmas no se pisan)', async () => {
    const { orchestrator, calls } = buildFixture({
      anchor: other('a', 20),
      pending: [other('b', 22), other('c', 23)],
      latestByReservation: { a: proof('dep-a') },
    });
    await orchestrator.executeTransfer({
      reservationId: 'a',
      amount: 105,
      minimum: 35,
    });
    expect(calls.order).toEqual([
      'room:a',
      'confirm:a',
      'room:b',
      'confirm:b',
      'room:c',
      'confirm:c',
    ]);
  });
});
