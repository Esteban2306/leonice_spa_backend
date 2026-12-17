import { createHmac } from 'node:crypto';
import {
  PASSPORT_HEADER,
  PASSPORT_REASON_HEADER,
  PASSPORT_SIGNATURE_HEADER,
  PASSPORT_STATUS_HEADER,
  CONVERSATION_ID_HEADER,
  depositVerificationOf,
  readPassport,
} from './conduit-passport.reader';

const SECRET = 'clave-de-prueba';
const NOW = new Date('2026-12-17T15:00:00Z');
const CONVERSATION = 'conv-1';

function passport(extra: Record<string, unknown> = {}) {
  return {
    version: 1,
    verificationId: 'ver-1',
    capability: 'image-analysis',
    tenantId: 't',
    conversationId: CONVERSATION,
    verdict: 'VALID',
    confidence: 0.92,
    reasonCodes: ['RULES_PASSED'],
    fields: { amount: 50000, reference: 'TRX-1', nested: { x: 1 } },
    hash: 'h',
    issuedAt: '2026-12-17T14:50:00.000Z',
    expiresAt: '2026-12-17T15:50:00.000Z',
    ...extra,
  };
}

function headersOf(
  body: unknown,
  options: { secret?: string; conversation?: string } = {},
) {
  const payload = Buffer.from(JSON.stringify(body)).toString('base64url');
  return {
    [PASSPORT_HEADER]: payload,
    [PASSPORT_SIGNATURE_HEADER]: createHmac('sha256', options.secret ?? SECRET)
      .update(payload)
      .digest('hex'),
    [CONVERSATION_ID_HEADER]: options.conversation ?? CONVERSATION,
  };
}

const read = (headers: Record<string, string>) =>
  readPassport(headers, { secret: SECRET, now: NOW });

describe('lectura del pasaporte de verificación de Conduit', () => {
  it('un pasaporte válido y firmado entrega el veredicto y los datos leídos', () => {
    const reading = read(headersOf(passport()));
    expect(reading).toEqual({
      kind: 'verified',
      verificationId: 'ver-1',
      verdict: 'VALID',
      confidence: 0.92,
      reasonCodes: ['RULES_PASSED'],
      fields: { amount: 50000, reference: 'TRX-1' },
      issuedAt: '2026-12-17T14:50:00.000Z',
    });
  });

  it('NEEDS_REVIEW también se lee', () => {
    const reading = read(headersOf(passport({ verdict: 'NEEDS_REVIEW' })));
    expect(reading.kind).toBe('verified');
  });

  it.each([
    [
      'firma alterada',
      { ...headersOf(passport()), [PASSPORT_SIGNATURE_HEADER]: 'a'.repeat(64) },
      'firma',
    ],
    ['otra clave', headersOf(passport(), { secret: 'otra' }), 'firma'],
    [
      'otra conversación',
      headersOf(passport(), { conversation: 'conv-2' }),
      'conversación',
    ],
    [
      'vencido',
      headersOf(passport({ expiresAt: '2026-12-17T14:59:00.000Z' })),
      'vencido',
    ],
    [
      'otra capacidad',
      headersOf(passport({ capability: 'foto-cabello' })),
      'capacidad',
    ],
    ['otra versión', headersOf(passport({ version: 2 })), 'versión'],
    [
      'veredicto INVALID',
      headersOf(passport({ verdict: 'INVALID' })),
      'veredicto',
    ],
    ['sin id', headersOf(passport({ verificationId: '' })), 'id'],
  ])('%s es inválido y nunca lanza', (_name, headers, why) => {
    expect(read(headers as Record<string, string>)).toEqual({
      kind: 'invalid',
      why,
    });
  });

  it('un cuerpo que no es JSON válido es inválido', () => {
    const payload = Buffer.from('no es json').toString('base64url');
    const headers = {
      [PASSPORT_HEADER]: payload,
      [PASSPORT_SIGNATURE_HEADER]: createHmac('sha256', SECRET)
        .update(payload)
        .digest('hex'),
      [CONVERSATION_ID_HEADER]: CONVERSATION,
    };
    expect(read(headers)).toEqual({ kind: 'invalid', why: 'formato' });
  });

  it('sin cabeceras es "ausente"', () => {
    expect(read({})).toEqual({ kind: 'absent' });
  });

  it('el aviso de que el análisis falló por motivos técnicos es "sin verificar"', () => {
    expect(
      read({
        [PASSPORT_STATUS_HEADER]: 'UNVERIFIED',
        [PASSPORT_REASON_HEADER]: 'ANALYSIS_ERROR',
      }),
    ).toEqual({ kind: 'unverified', reason: 'ANALYSIS_ERROR' });
  });

  it('una cabecera de "sin verificar" no sirve para hacerse pasar por un pasaporte', () => {
    const forged = read({
      [PASSPORT_HEADER]: 'x',
      [PASSPORT_SIGNATURE_HEADER]: 'y',
      [PASSPORT_STATUS_HEADER]: 'VALID',
    });
    expect(forged.kind).toBe('invalid');
  });
});

describe('qué se guarda en el depósito según la lectura', () => {
  it('verificado: id, estado y datos', () => {
    const data = depositVerificationOf(read(headersOf(passport())));
    expect(data.conduitVerificationId).toBe('ver-1');
    expect(data.verificationStatus).toBe('VERIFIED');
    expect(data.verificationData).toMatchObject({
      verdict: 'VALID',
      reasonCodes: ['RULES_PASSED'],
      fields: { amount: 50000 },
    });
  });

  it('a revisar, sin verificar, inválido y ausente no llevan id de veredicto', () => {
    expect(
      depositVerificationOf(
        read(headersOf(passport({ verdict: 'NEEDS_REVIEW' }))),
      ),
    ).toMatchObject({
      verificationStatus: 'NEEDS_REVIEW',
      conduitVerificationId: 'ver-1',
    });
    expect(
      depositVerificationOf({ kind: 'unverified', reason: 'NOT_ANALYZED' }),
    ).toEqual({
      conduitVerificationId: null,
      verificationStatus: 'UNVERIFIED',
      verificationData: { reason: 'NOT_ANALYZED' },
    });
    expect(
      depositVerificationOf({ kind: 'invalid', why: 'firma' })
        .verificationStatus,
    ).toBe('INVALID_PASSPORT');
    expect(depositVerificationOf({ kind: 'absent' })).toEqual({
      conduitVerificationId: null,
      verificationStatus: 'ABSENT',
      verificationData: null,
    });
  });
});
