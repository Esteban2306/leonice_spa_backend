import { NotFoundException } from '@nestjs/common';
import { DepositStatus, ReservationStatus } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { DomainException } from '../../common/exceptions/domain.exception';
import { EVENT_TYPES } from '../../common/events/constants/event.types';
import { EventBusService } from '../../common/events/event.service';
import { ReservationsRepository } from '../../reservations/repositories/reservations.repository';
import { DepositsRepository } from '../repositories/deposits.repositories';
import { RejectDepositOrchestrator } from './reject-deposit.orchestrator';

interface FixtureOptions {
  latestDepositStatus: DepositStatus | null;
  reservationStatus: ReservationStatus;
  rejectApplies?: boolean;
}

interface Published {
  type: string;
  payload: Record<string, unknown>;
}

const buildFixture = (options: FixtureOptions) => {
  const calls: string[] = [];
  const published: Published[] = [];

  const depositsRepository = {
    findLatestByReservationId: () =>
      Promise.resolve(
        options.latestDepositStatus
          ? { id: 'd1', status: options.latestDepositStatus }
          : null,
      ),
    markRejectedIfPending: () => {
      calls.push('reject');
      return Promise.resolve(options.rejectApplies ?? true);
    },
    findById: (id: string) =>
      Promise.resolve({ id, status: DepositStatus.RECHAZADO }),
  };
  const reservationsRepository = {
    findByIdWithClientPhone: () =>
      Promise.resolve({
        id: 'r1',
        clientId: 'c1',
        status: options.reservationStatus,
        client: { phone: '573000000000', name: 'Ana' },
      }),
  };
  const eventBus = {
    publish: (type: string, payload: Record<string, unknown>) => {
      calls.push('publish');
      published.push({ type, payload });
    },
  };

  const prisma = {
    client: {
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        calls.push('tx:begin');
        const result = await fn({});
        calls.push('tx:commit');
        return result;
      },
    },
  };

  const orchestrator = new RejectDepositOrchestrator(
    prisma as unknown as PrismaService,
    depositsRepository as unknown as DepositsRepository,
    reservationsRepository as unknown as ReservationsRepository,
    eventBus as unknown as EventBusService,
  );

  return { orchestrator, calls, published };
};

describe('RejectDepositOrchestrator', () => {
  it('rechaza en una transacción y avisa sin plazo', async () => {
    const { orchestrator, calls, published } = buildFixture({
      latestDepositStatus: DepositStatus.PENDIENTE,
      reservationStatus: ReservationStatus.PENDIENTE_DEPOSITO,
    });

    await orchestrator.execute('r1', 'admin1', 'Comprobante ilegible');

    expect(calls).toEqual(['tx:begin', 'reject', 'tx:commit', 'publish']);
    expect(published[0]?.type).toBe(EVENT_TYPES.DEPOSIT_REJECTED);
    expect(published[0]?.payload).toMatchObject({
      reservationId: 'r1',
      clientId: 'c1',
      clientPhone: '573000000000',
      reason: 'Comprobante ilegible',
      newDeadline: null,
    });
  });

  it('lanza NotFound si no hay comprobante', async () => {
    const { orchestrator, calls } = buildFixture({
      latestDepositStatus: null,
      reservationStatus: ReservationStatus.PENDIENTE_DEPOSITO,
    });

    await expect(
      orchestrator.execute('r1', 'admin1', 'motivo'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(calls).toHaveLength(0);
  });

  it('lanza DomainException si el comprobante ya fue procesado', async () => {
    const { orchestrator, calls } = buildFixture({
      latestDepositStatus: DepositStatus.CONFIRMADO,
      reservationStatus: ReservationStatus.PENDIENTE_DEPOSITO,
    });

    await expect(
      orchestrator.execute('r1', 'admin1', 'motivo'),
    ).rejects.toBeInstanceOf(DomainException);
    expect(calls).toHaveLength(0);
  });

  it('si otro proceso ya procesó el comprobante responde DEPOSIT_CONCURRENT_CHANGE sin avisar', async () => {
    const { orchestrator, calls, published } = buildFixture({
      latestDepositStatus: DepositStatus.PENDIENTE,
      reservationStatus: ReservationStatus.PENDIENTE_DEPOSITO,
      rejectApplies: false,
    });

    const error = await orchestrator
      .execute('r1', 'admin1', 'motivo')
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AppException);
    expect((error as AppException).code).toBe('DEPOSIT_CONCURRENT_CHANGE');
    expect(calls).toEqual(['tx:begin', 'reject']);
    expect(published).toHaveLength(0);
  });
});
