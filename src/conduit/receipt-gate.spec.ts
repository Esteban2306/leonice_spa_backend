import { receiptGate } from '../../prisma/receipt-gate';

const ENV = {
  CONDUIT_BASE_URL: 'https://conduit.test',
  CONDUIT_API_KEY: 'k',
  CONDUIT_DEFAULT_BOT_ID: 'bot-1',
};

function mockFetch(responses: Record<string, unknown>) {
  const calls: Array<{ method: string; path: string; body?: unknown }> = [];
  global.fetch = jest.fn((url: URL, init: RequestInit) => {
    const path = url.pathname.replace('/api/v1/', '');
    calls.push({
      method: init.method!,
      path,
      body: init.body ? JSON.parse(init.body as string) : undefined,
    });
    return Promise.resolve(
      new Response(JSON.stringify(responses[path] ?? {}), { status: 200 }),
    );
  }) as never;
  return calls;
}

const tool = { id: 'tool-1', name: 'registrar_comprobante_automatico' };
const base = {
  'bots/bot-1/tools': [tool],
  'bots/bot-1/specialists': [
    { capability: 'image-analysis', mode: 'ACTIVE', specialistId: 's1' },
  ],
  'specialists/s1/models': [{ isActive: true }],
};

describe('puerta de verificación del comprobante', () => {
  const log = jest.fn();
  beforeEach(() => log.mockClear());

  it('en simulación no cambia nada', async () => {
    const calls = mockFetch(base);
    await receiptGate('on', ENV, log);
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
    expect(String(log.mock.calls[0])).toContain('SIMULACIÓN');
  });

  it('al aplicar exige un veredicto aprobado y procesa si el análisis falla', async () => {
    const calls = mockFetch(base);
    await receiptGate('on', { ...ENV, CONDUIT_GATE_APPLY: 'true' }, log);
    expect(calls.find((c) => c.method === 'PATCH')).toEqual({
      method: 'PATCH',
      path: 'bots/bot-1/tools/tool-1',
      body: {
        verificationCapability: 'image-analysis',
        acceptedVerdicts: ['VALID', 'NEEDS_REVIEW'],
        onTechnicalFailure: 'PROCEED_UNVERIFIED',
      },
    });
  });

  it('se niega a encender si el vínculo no está ACTIVE', async () => {
    const calls = mockFetch({
      ...base,
      'bots/bot-1/specialists': [
        { capability: 'image-analysis', mode: 'OFF', specialistId: 's1' },
      ],
    });
    await expect(
      receiptGate('on', { ...ENV, CONDUIT_GATE_APPLY: 'true' }, log),
    ).rejects.toThrow(/ACTIVE/);
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('se niega a encender si el especialista no tiene un modelo activo', async () => {
    mockFetch({ ...base, 'specialists/s1/models': [] });
    await expect(
      receiptGate('on', { ...ENV, CONDUIT_GATE_APPLY: 'true' }, log),
    ).rejects.toThrow(/modelo activo/);
  });

  it('apagar no exige nada y quita la puerta', async () => {
    const calls = mockFetch({
      'bots/bot-1/tools': [tool],
    });
    await receiptGate('off', { ...ENV, CONDUIT_GATE_APPLY: 'true' }, log);
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      verificationCapability: null,
    });
  });
});
