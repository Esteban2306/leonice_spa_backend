import { createHmac } from 'node:crypto';
import request from 'supertest';
import { createSecurityApp, SecurityApp } from './app-harness';

const SECRET = 'secreto-de-eventos-para-pruebas-0123456789';
const URL = '/api/v1/integrations/conduit/events';

/** Cuerpo y cabeceras como los manda Conduit. */
function signed(body: Record<string, unknown>, secret = SECRET) {
  const raw = JSON.stringify(body);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', secret)
    .update(`${timestamp}.${raw}`)
    .digest('hex');
  return {
    raw,
    headers: {
      'Content-Type': 'application/json',
      'X-Conduit-Timestamp': timestamp,
      'X-Conduit-Signature-V2': `sha256=${signature}`,
    },
  };
}

const body = {
  event: 'connection.status',
  timestamp: '2026-12-14T12:00:00.000Z',
  id: 'evt_it_1',
  type: 'connection.status',
  version: 1,
  tenantId: 't1',
  occurredAt: '2026-12-14T11:59:59.000Z',
  aggregateType: 'connection',
  aggregateId: 'c1',
  sequence: 1,
  data: { connectionId: 'c1', status: 'CONNECTED' },
};

describe('eventos de Conduit en formato 2', () => {
  let ctx: SecurityApp;
  const previous = process.env.CONDUIT_EVENTS_WEBHOOK_SECRET;
  const post = (message: ReturnType<typeof signed>) =>
    request(ctx.app.getHttpServer() as never)
      .post(URL)
      .set(message.headers)
      .send(message.raw);

  beforeAll(async () => {
    process.env.CONDUIT_EVENTS_WEBHOOK_SECRET = SECRET;
    ctx = await createSecurityApp();
  });

  afterAll(async () => {
    process.env.CONDUIT_EVENTS_WEBHOOK_SECRET = previous;
    await ctx.app.close();
  });

  it('acepta el envoltorio completo firmado, sin cookie ni CSRF', async () => {
    const res = await post(signed(body));
    expect(res.status).toBe(200);
  });

  it('sin secreto configurado responde 503, que Conduit reintenta', async () => {
    delete process.env.CONDUIT_EVENTS_WEBHOOK_SECRET;
    const bare = await createSecurityApp();
    const message = signed(body);
    const res = await request(bare.app.getHttpServer() as never)
      .post(URL)
      .set(message.headers)
      .send(message.raw);
    await bare.app.close();
    process.env.CONDUIT_EVENTS_WEBHOOK_SECRET = SECRET;
    expect(res.status).toBe(503);
  });

  it('rechaza la firma de otro secreto', async () => {
    const res = await post(signed(body, 'otro-secreto'));
    expect(res.status).toBe(401);
  });
});
