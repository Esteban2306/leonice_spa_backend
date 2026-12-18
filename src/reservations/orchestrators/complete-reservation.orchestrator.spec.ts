import { Prisma, ReservationStatus } from '@prisma/client';
import { EVENT_TYPES } from '../../common/events/constants/event.types';
import { CompleteReservationOrchestrator } from './complete-reservation.orchestrator';

const reservation = (status: ReservationStatus, completedAt: Date | null) => ({
  id: 'r1',
  clientId: 'c1',
  treatmentId: 't1',
  categoryId: 'k1',
  status,
  completedAt,
});

function build(status: ReservationStatus, hasPayment: boolean) {
  const tx = {
    reservationPayment: { create: jest.fn().mockResolvedValue({}) },
    treatment: {
      findUniqueOrThrow: jest
        .fn()
        .mockResolvedValue({ id: 't1', name: 'Alisado' }),
    },
    siigoSync: { create: jest.fn().mockResolvedValue({}) },
  };
  const prisma = {
    client: {
      reservationPayment: {
        findUnique: jest
          .fn()
          .mockResolvedValue(hasPayment ? { id: 'p1' } : null),
      },
      $transaction: jest.fn((fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    },
  };
  const completedAt =
    status === ReservationStatus.COMPLETADA
      ? new Date('2026-12-18T19:00:00Z')
      : null;
  const repository = {
    findById: jest.fn().mockResolvedValue(reservation(status, completedAt)),
    updateStatusIfCurrent: jest.fn().mockResolvedValue(true),
  };
  const settlement = {
    compute: jest
      .fn()
      .mockResolvedValue({ price: 100, advance: 0, advanceShared: false }),
  };
  const eventBus = { publish: jest.fn() };
  const orchestrator = new CompleteReservationOrchestrator(
    prisma as never,
    repository as never,
    settlement as never,
    eventBus as never,
  );
  return { orchestrator, tx, repository, eventBus };
}

const command = {
  reservationId: 'r1',
  adminUserId: 'u1',
  cashAmount: 100,
  transferAmount: 0,
};

describe('terminar una cita', () => {
  it('desde CITA_EN_CURSO la completa, registra el cobro y avisa una vez', async () => {
    const { orchestrator, tx, repository, eventBus } = build(
      ReservationStatus.CITA_EN_CURSO,
      false,
    );
    await orchestrator.execute(command);
    expect(repository.updateStatusIfCurrent).toHaveBeenCalledTimes(1);
    expect(tx.reservationPayment.create).toHaveBeenCalledTimes(1);
    expect(tx.siigoSync.create).toHaveBeenCalledTimes(1);
    expect(eventBus.publish).toHaveBeenCalledWith(
      EVENT_TYPES.RESERVATION_COMPLETED,
      expect.anything(),
    );
  });

  it('si ya está completada y cobrada no hace nada', async () => {
    const { orchestrator, tx, repository, eventBus } = build(
      ReservationStatus.COMPLETADA,
      true,
    );
    await orchestrator.execute(command);
    expect(repository.updateStatusIfCurrent).not.toHaveBeenCalled();
    expect(tx.reservationPayment.create).not.toHaveBeenCalled();
    expect(eventBus.publish).not.toHaveBeenCalled();
  });

  it('si se cerró sola y falta el cobro, registra solo el cobro sin repetir el cierre', async () => {
    const { orchestrator, tx, repository, eventBus } = build(
      ReservationStatus.COMPLETADA,
      false,
    );
    await orchestrator.execute(command);
    expect(repository.updateStatusIfCurrent).not.toHaveBeenCalled();
    expect(tx.reservationPayment.create).toHaveBeenCalledTimes(1);
    expect(tx.siigoSync.create).toHaveBeenCalledTimes(1);
    expect(eventBus.publish).not.toHaveBeenCalled();
  });

  it('dos cobros a la vez sobre una cita ya completada: el segundo no falla', async () => {
    const { orchestrator, tx } = build(ReservationStatus.COMPLETADA, false);
    tx.reservationPayment.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    await expect(orchestrator.execute(command)).resolves.toBeDefined();
  });
});
