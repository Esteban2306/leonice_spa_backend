import { ConduitSupportToolsController } from './conduit-support-tools.controller';
import { TeamHandoffService } from './handoff/team-handoff.service';
import { memoryCache } from '../../test/helpers/memory-cache';

function build(results: boolean[]) {
  const publishAsync = jest.fn((_type?: unknown, _payload?: unknown) =>
    Promise.resolve(results),
  );
  const clients = {
    findByPhone: jest.fn(() => Promise.resolve({ name: 'Diana' })),
  };
  const controller = new ConduitSupportToolsController(
    {} as never,
    clients as never,
    { publishAsync } as never,
    {} as never,
    {} as never,
    new TeamHandoffService(
      memoryCache() as never,
      clients as never,
      { publishAsync } as never,
    ),
    { findAllCurrentlyValid: jest.fn(() => Promise.resolve([])) } as never,
    {
      afterPurchase: jest.fn(() => Promise.resolve(null)),
      current: jest.fn(() => Promise.resolve([])),
    } as never,
    {} as never,
  );
  return { controller, publishAsync };
}

const req = { conduitContact: { phone: '573001112233', lid: null } } as never;

describe('POST conduit/handoff', () => {
  it('confirma el traspaso solo si el aviso quedó encolado para algún administrador', async () => {
    const { controller, publishAsync } = build([true]);
    const out = await controller.handoff(
      { reason: 'Quiere hablar con alguien' },
      req,
      'idem-1',
    );
    expect(out).toMatchObject({ handedOff: true, teamNotified: true });
    expect(publishAsync).toHaveBeenCalledTimes(1);
    expect(publishAsync.mock.calls[0][1]).toMatchObject({
      phone: '573001112233',
      clientName: 'Diana',
      requestId: 'idem-1',
    });
  });

  it('sin destinatarios activos no promete nada y lo dice', async () => {
    const { controller } = build([false]);
    const out = await controller.handoff({ reason: 'Queja' }, req);
    expect(out).toMatchObject({ handedOff: false, teamNotified: false });
    expect(out.message).toMatch(/no prometas/);
  });
});

describe('POST conduit/handoff/owner', () => {
  it('pide el aviso solo para Leo y le dice al bot que no dé su número', async () => {
    const { controller, publishAsync } = build([true]);
    const out = await controller.ownerHandoff(
      { reason: 'Quiere hablar con Leo', summary: 'Tema personal' },
      req,
      'idem-2',
    );
    expect(publishAsync.mock.calls[0][1]).toMatchObject({
      target: 'OWNER',
      reason: 'Quiere hablar con Leo',
      requestId: 'idem-2',
    });
    expect(out).toMatchObject({ handedOff: true, teamNotified: true });
    expect(out.message).toMatch(/No des su número/);
  });

  it('el traspaso normal sigue yendo a todo el equipo', async () => {
    const { controller, publishAsync } = build([true]);
    await controller.handoff({ reason: 'Queja' }, req);
    expect(publishAsync.mock.calls[0][1]).toMatchObject({ target: 'TEAM' });
  });

  it('si no se pudo avisar, no promete que Leo escribirá', async () => {
    const { controller } = build([false]);
    const out = await controller.ownerHandoff({ reason: 'Leo' }, req);
    expect(out).toMatchObject({ handedOff: false, teamNotified: false });
    expect(out.message).toMatch(/no prometas/);
  });
});

describe('POST conduit/handoff/advice', () => {
  it('le pide a una profesional del equipo que recomiende y le dice al bot que espere su respuesta', async () => {
    const { controller, publishAsync } = build([true]);
    const out = await controller.adviceRequest(
      { reason: 'No sabe qué tratamiento le sirve; tiene el cabello seco' },
      req,
    );
    expect(out).toMatchObject({ teamNotified: true, awaitTeamAnswer: true });
    expect(
      (publishAsync.mock.calls[0][1] as { reason: string }).reason,
    ).toContain('cierra con tratamiento y precio');
  });

  it('si nadie puede responder, el bot recomienda por su cuenta y no espera', async () => {
    const { controller } = build([false]);
    const out = await controller.adviceRequest({ reason: 'No sabe' }, req);
    expect(out).toMatchObject({ teamNotified: false, awaitTeamAnswer: false });
    expect(out.message).toMatch(/recomendar_para/);
  });
});
