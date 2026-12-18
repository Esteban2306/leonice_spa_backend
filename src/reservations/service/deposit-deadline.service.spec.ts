import { Prisma } from '@prisma/client';
import { Queue } from 'bullmq';
import { JOB_NAMES } from '../../infrastructure/queue/queue.constants';
import { ReservationsRepository } from '../repositories/reservations.repository';
import { DepositDeadlineService } from './deposit-deadline.service';

const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 9, day, hour, minute, 0, 0);

interface RunningDeadline {
  id: string;
  scheduledStart: Date;
  depositClockStartedAt: Date;
  depositExpiresAt: Date;
}

const buildFixture = (options: {
  running?: RunningDeadline[];
  casFailsFor?: string[];
  queueError?: Error;
}) => {
  const updates: Array<{ id: string; previous: Date; next: Date }> = [];
  const enqueued: Array<{ name: string; delay: number | undefined }> = [];
  const reminders: Array<{ name: string; data: unknown; delay?: number }> = [];

  const reservationsRepository = {
    findDepositDeadlinesRunningDuring: () =>
      Promise.resolve(options.running ?? []),
    extendDepositDeadlineIfUnchanged: (
      id: string,
      previous: Date,
      next: Date,
    ) => {
      updates.push({ id, previous, next });
      return Promise.resolve(!(options.casFailsFor ?? []).includes(id));
    },
  };
  const queue = {
    add: (name: string, _data: unknown, opts?: { delay?: number }) => {
      enqueued.push({ name, delay: opts?.delay });
      return options.queueError
        ? Promise.reject(options.queueError)
        : Promise.resolve({});
    },
  };

  const service = new DepositDeadlineService(
    reservationsRepository as unknown as ReservationsRepository,
    queue as unknown as Queue,
    {
      add: (name: string, data: unknown, opts?: { delay?: number }) => {
        reminders.push({ name, data, delay: opts?.delay });
        return Promise.resolve({});
      },
    } as unknown as Queue,
  );
  return { service, updates, enqueued, reminders };
};

const tx = {} as Prisma.TransactionClient;

describe('DepositDeadlineService.computeExpiry', () => {
  it('da 24 horas desde que se reservó', async () => {
    const { service } = buildFixture({});
    await expect(service.computeExpiry(at(22, 20), at(31, 9))).resolves.toEqual(
      at(23, 20),
    );
  });

  it('nunca vence después de la cita', async () => {
    const { service } = buildFixture({});
    await expect(service.computeExpiry(at(22, 20), at(23, 9))).resolves.toEqual(
      at(23, 9),
    );
  });
});

describe('DepositDeadlineService.extendForScheduleChange', () => {
  const running = (id: string, depositExpiresAt: Date): RunningDeadline => ({
    id,
    scheduledStart: at(31, 9),
    depositClockStartedAt: at(22, 20),
    depositExpiresAt,
  });

  it('alarga a 24 horas un plazo en curso que era más corto', async () => {
    const { service, updates } = buildFixture({
      running: [running('r1', at(23, 10))],
    });

    const extended = await service.extendForScheduleChange(at(23, 0), tx);

    expect(extended).toEqual([
      { reservationId: 'r1', depositExpiresAt: at(23, 20) },
    ]);
    expect(updates).toEqual([
      { id: 'r1', previous: at(23, 10), next: at(23, 20) },
    ]);
  });

  it('nunca acorta un plazo ya comunicado al cliente', async () => {
    const { service, updates } = buildFixture({
      running: [running('r1', at(24, 9))],
    });

    await expect(
      service.extendForScheduleChange(at(23, 0), tx),
    ).resolves.toEqual([]);
    expect(updates).toEqual([]);
  });

  it('omite la reserva si su plazo cambió en paralelo', async () => {
    const { service } = buildFixture({
      running: [running('r1', at(23, 10)), running('r2', at(23, 10))],
      casFailsFor: ['r1'],
    });

    const extended = await service.extendForScheduleChange(at(23, 0), tx);

    expect(extended.map((e) => e.reservationId)).toEqual(['r2']);
  });
});

describe('DepositDeadlineService.scheduleTimeout', () => {
  it('encola deposito-timeout con el retraso hasta el vencimiento', async () => {
    const { service, enqueued } = buildFixture({});
    const expiresAt = new Date(Date.now() + 60_000);

    await service.scheduleTimeout('r1', expiresAt);

    expect(enqueued[0]?.name).toBe(JOB_NAMES.DEPOSITO_TIMEOUT);
    expect(enqueued[0]?.delay).toBeGreaterThan(55_000);
    expect(enqueued[0]?.delay).toBeLessThanOrEqual(60_000);
  });

  it('si Redis no acepta el job no rompe el flujo: lo cubre el barrido', async () => {
    const { service } = buildFixture({ queueError: new Error('redis caído') });
    await expect(
      service.scheduleTimeout('r1', new Date()),
    ).resolves.toBeUndefined();
  });
});

describe('DepositDeadlineService.scheduleHoldFlow', () => {
  const HOUR = 3_600_000;

  it('con tiempo de sobra: cancelación al plazo y un recordatorio al pasar el cupo', async () => {
    const { service, enqueued, reminders } = buildFixture({});
    const now = Date.now();
    await service.scheduleHoldFlow('r1', {
      slotHeldUntil: new Date(now + 12 * HOUR),
      depositExpiresAt: new Date(now + 36 * HOUR),
    });
    expect(enqueued).toHaveLength(1);
    expect(reminders).toHaveLength(1);
    expect(reminders[0].data).toMatchObject({ kind: 'HOLD_ENDED' });
    expect(reminders[0].delay).toBeGreaterThan(11.9 * HOUR);
    expect(reminders[0].delay).toBeLessThan(12.1 * HOUR);
  });

  it('con la cita cerca: un recordatorio 30 minutos antes de que empiece', async () => {
    const { service, reminders } = buildFixture({});
    const now = Date.now();
    await service.scheduleHoldFlow('r1', {
      slotHeldUntil: null,
      depositExpiresAt: new Date(now + 5 * HOUR),
    });
    expect(reminders).toHaveLength(1);
    expect(reminders[0].data).toMatchObject({ kind: 'BEFORE_START' });
    expect(reminders[0].delay).toBeGreaterThan(4.4 * HOUR);
    expect(reminders[0].delay).toBeLessThan(4.6 * HOUR);
  });

  it('con la cita a menos de media hora no manda recordatorio', async () => {
    const { service, enqueued, reminders } = buildFixture({});
    await service.scheduleHoldFlow('r1', {
      slotHeldUntil: null,
      depositExpiresAt: new Date(Date.now() + 20 * 60_000),
    });
    expect(enqueued).toHaveLength(1);
    expect(reminders).toHaveLength(0);
  });

  it('si el cupo termina casi al plazo, igual recuerda antes de que empiece', async () => {
    const { service, reminders } = buildFixture({});
    const now = Date.now();
    await service.scheduleHoldFlow('r1', {
      slotHeldUntil: new Date(now + 4.9 * HOUR),
      depositExpiresAt: new Date(now + 5 * HOUR),
    });
    expect(reminders).toHaveLength(1);
    expect(reminders[0].data).toMatchObject({ kind: 'BEFORE_START' });
  });
});
