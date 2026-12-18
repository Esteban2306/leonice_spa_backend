import { seedConduitSpecialist } from '../../prisma/seed-conduit-specialist';

const env = {
  CONDUIT_BASE_URL: 'https://conduit.test',
  CONDUIT_API_KEY: 'k',
  CONDUIT_DEFAULT_BOT_ID: 'bot',
  CONDUIT_SPECIALIST_MODEL_KEY: 'secret-model-key',
  CONDUIT_SPECIALIST_ENABLE_IMAGES: 'true',
};

describe('especialista de comprobantes: simulación', () => {
  const calls: Array<{ method: string; path: string }> = [];
  const original = global.fetch;

  beforeEach(() => {
    calls.length = 0;
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    global.fetch = jest.fn((url: URL, init: RequestInit) => {
      const path = url.pathname.replace('/api/v1/', '');
      calls.push({ method: init.method ?? 'GET', path });
      if (path === 'specialists/by-key/comprobante-anticipo') {
        return Promise.resolve(new Response('{}', { status: 404 }));
      }
      return Promise.resolve(new Response('[]', { status: 200 }));
    });
  });

  afterEach(() => {
    global.fetch = original;
    jest.restoreAllMocks();
  });

  it('solo lee: no crea, no vincula ni toca el análisis de imágenes', async () => {
    await seedConduitSpecialist({
      ...env,
      CONDUIT_SPECIALIST_DRY_RUN: 'true',
    });
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((c) => c.method === 'GET')).toBe(true);
  });

  it('sin simulación sí escribe (crea el especialista)', async () => {
    await seedConduitSpecialist(env).catch(() => undefined);
    expect(calls.some((c) => c.method === 'POST')).toBe(true);
  });
});
