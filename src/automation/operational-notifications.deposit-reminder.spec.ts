import { ReservationStatus } from '@prisma/client';
import { OperationalNotificationsService } from './operational-notifications.service';

const ctx = { idempotencyKey: 'k1', companyEventId: 'e1' };
const NOW = new Date('2026-12-01T10:00:00.000Z');
const EXPIRES = new Date('2026-12-02T22:00:00.000Z');

function build(overrides: Record<string, unknown> = {}) {
  const row = {
    id: 'r1',
    comboGroupId: null,
    status: ReservationStatus.PENDIENTE_DEPOSITO,
    scheduledStart: new Date('2026-12-02T22:00:00.000Z'),
    depositExpiresAt: EXPIRES,
    client: { name: 'Marta Pérez', phone: '573001112233' },
    treatment: { name: 'Alisado' },
    ...overrides,
  };
  const prisma = {
    client: {
      businessSettings: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ depositReminderEnabled: true }),
      },
      depositRecord: { findMany: jest.fn().mockResolvedValue([]) },
    },
  };
  const conduit = {
    sendWhatsappMessage: jest
      .fn()
      .mockResolvedValue({ delivered: true, messageId: 'm1' }),
  };
  const templates = { resolve: jest.fn().mockResolvedValue('tpl') };
  const service = new OperationalNotificationsService(
    { get: jest.fn() } as never,
    conduit as never,
    {
      findManyByIdsWithDetails: jest.fn().mockResolvedValue([row]),
      findByComboGroupId: jest.fn().mockResolvedValue([row]),
    } as never,
    {} as never,
    { log: jest.fn().mockResolvedValue(undefined) } as never,
    templates as never,
    prisma as never,
  );
  return { service, conduit, templates };
}

describe('recordatorio del anticipo', () => {
  it('con la cita cerca usa la plantilla del plazo, con la hora en que vence', async () => {
    const { service, conduit, templates } = build();
    await service.notifyClientDepositReminder(
      {
        reservationId: 'r1',
        expiresAt: EXPIRES.toISOString(),
        kind: 'BEFORE_START',
      },
      ctx,
      NOW,
    );
    expect(templates.resolve).toHaveBeenCalledWith(
      'CONDUIT_TEMPLATE_CLIENT_DEPOSIT_REMINDER',
    );
    const sent = (
      conduit.sendWhatsappMessage.mock.calls as [
        { variables: Record<string, string> },
      ][]
    )[0][0];
    expect(sent.variables.plazo).toBeDefined();
    expect(sent.variables.nombre).toBe('Marta');
  });

  it('pasadas las horas del cupo pide el abono para apartar el cupo, sin hablar de plazos ni de fantasmas', async () => {
    const { service, conduit, templates } = build();
    await service.notifyClientDepositReminder(
      {
        reservationId: 'r1',
        expiresAt: EXPIRES.toISOString(),
        kind: 'HOLD_ENDED',
      },
      ctx,
      NOW,
    );
    expect(templates.resolve).toHaveBeenCalledWith(
      'CONDUIT_TEMPLATE_CLIENT_DEPOSIT_HOLD_REMINDER',
    );
    const sent = (
      conduit.sendWhatsappMessage.mock.calls as [
        { variables: Record<string, string> },
      ][]
    )[0][0];
    expect(Object.keys(sent.variables).sort()).toEqual([
      'fecha',
      'nombre',
      'tratamiento',
    ]);
  });

  it('si la cita ya no espera anticipo, no avisa', async () => {
    const { service, conduit } = build({
      status: ReservationStatus.CONFIRMADA,
    });
    await service.notifyClientDepositReminder(
      {
        reservationId: 'r1',
        expiresAt: EXPIRES.toISOString(),
        kind: 'HOLD_ENDED',
      },
      ctx,
      NOW,
    );
    expect(conduit.sendWhatsappMessage).not.toHaveBeenCalled();
  });
});
