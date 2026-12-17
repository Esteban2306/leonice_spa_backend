import { ServiceUnavailableException } from '@nestjs/common';
import { ConduitDomainEventsController } from './conduit-domain-events.controller';

/** Cuerpo tal como lo arma Conduit en formato 2. */
const event = (type: string, data: Record<string, unknown>) => ({
  event: type,
  timestamp: '2026-12-14T12:00:00.000Z',
  id: 'evt_1',
  type,
  version: 1,
  tenantId: 't1',
  occurredAt: '2026-12-14T11:59:59.000Z',
  aggregateType: 'conversation',
  aggregateId: 'c1',
  sequence: 4,
  data: { conversationId: 'c1', ...data },
});

function build(options: { notified?: boolean; seen?: boolean } = {}) {
  const events = {
    publishAsync: jest.fn().mockResolvedValue([options.notified ?? true]),
  };
  const clients = { findByPhone: jest.fn().mockResolvedValue({ name: 'Ana' }) };
  const cache = {
    setIfAbsent: jest.fn().mockResolvedValue(!options.seen),
    delete: jest.fn().mockResolvedValue(undefined),
  };
  const controller = new ConduitDomainEventsController(
    clients as never,
    events as never,
    cache as never,
  );
  return { controller, events, cache };
}

const stalled = event('conversation.stalled', {
  contact: '573001112233',
  attempts: 3,
});

describe('eventos de Conduit en formato 2', () => {
  it('conversación estancada: avisa al equipo una vez', async () => {
    const w = build();
    await expect(w.controller.receive(stalled)).resolves.toEqual({
      received: true,
    });
    expect(w.events.publishAsync).toHaveBeenCalledWith(
      'conduit.chat_stalled',
      expect.objectContaining({
        clientName: 'Ana',
        eventId: 'evt_1',
        lid: null,
      }),
    );
  });

  it('con solo un LID avisa por el LID', async () => {
    const w = build();
    await w.controller.receive(
      event('conversation.stalled', { contact: '12345@lid' }),
    );
    expect(w.events.publishAsync).toHaveBeenCalledWith(
      'conduit.chat_stalled',
      expect.objectContaining({ phone: null, lid: '12345' }),
    );
  });

  it('un evento repetido no vuelve a avisar', async () => {
    const w = build({ seen: true });
    await expect(w.controller.receive(stalled)).resolves.toMatchObject({
      duplicate: true,
    });
    expect(w.events.publishAsync).not.toHaveBeenCalled();
  });

  it('si no se pudo avisar responde 503 y lo libera para el reintento', async () => {
    const w = build({ notified: false });
    await expect(w.controller.receive(stalled)).rejects.toThrow(
      ServiceUnavailableException,
    );
    expect(w.cache.delete).toHaveBeenCalledWith('conduit:domain-event:evt_1');
  });

  it('conexión y traspaso tomado solo quedan registrados', async () => {
    const w = build();
    for (const body of [
      event('connection.status', {
        status: 'DISCONNECTED',
        previousStatus: 'CONNECTED',
      }),
      event('handoff.claimed', { by: 'team_activity' }),
    ]) {
      await expect(w.controller.receive(body)).resolves.toEqual({
        received: true,
      });
    }
    expect(w.events.publishAsync).not.toHaveBeenCalled();
  });

  it('un tipo que no usamos se acepta sin procesar, para no perderlo en reintentos', async () => {
    const w = build();
    await expect(
      w.controller.receive(event('message.received', { text: 'hola' })),
    ).resolves.toMatchObject({ ignored: true });
  });
});
