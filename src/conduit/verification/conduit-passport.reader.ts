import { createHmac, timingSafeEqual } from 'node:crypto';

/** Capacidad de Conduit que verifica comprobantes de pago por imagen. */
export const RECEIPT_CAPABILITY = 'image-analysis';

export const PASSPORT_HEADER = 'x-conduit-verification';
export const PASSPORT_SIGNATURE_HEADER = 'x-conduit-verification-signature';
export const PASSPORT_STATUS_HEADER = 'x-conduit-verification-status';
export const PASSPORT_REASON_HEADER = 'x-conduit-verification-reason';
export const CONVERSATION_ID_HEADER = 'x-conduit-conversation-id';

export type PassportHeaders = Record<string, string | string[] | undefined>;

export interface VerifiedPassport {
  verificationId: string;
  verdict: 'VALID' | 'NEEDS_REVIEW';
  confidence: number | null;
  reasonCodes: string[];
  fields: Record<string, string | number | boolean | null>;
  issuedAt: string;
}

/**
 * Lo que Leonice sabe de la verificación de una imagen. Leerlo nunca lanza:
 * ante cualquier duda el comprobante se trata como sin verificar y queda
 * pendiente de revisión, que es el comportamiento de siempre.
 */
export type PassportReading =
  | ({ kind: 'verified' } & VerifiedPassport)
  | { kind: 'unverified'; reason: string }
  | { kind: 'absent' }
  | { kind: 'invalid'; why: string };

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function equalHex(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function scalarFields(
  value: unknown,
): Record<string, string | number | boolean | null> {
  if (!isRecord(value)) return {};
  const out: Record<string, string | number | boolean | null> = {};
  for (const [key, item] of Object.entries(value)) {
    if (
      item === null ||
      typeof item === 'string' ||
      typeof item === 'number' ||
      typeof item === 'boolean'
    ) {
      out[key] = item;
    }
  }
  return out;
}

export function readPassport(
  headers: PassportHeaders,
  options: { secret: string; now?: Date },
): PassportReading {
  const payload = first(headers[PASSPORT_HEADER]);
  const signature = first(headers[PASSPORT_SIGNATURE_HEADER]);

  if (!payload || !signature) {
    if (first(headers[PASSPORT_STATUS_HEADER]) === 'UNVERIFIED') {
      return {
        kind: 'unverified',
        reason: first(headers[PASSPORT_REASON_HEADER]) ?? 'UNKNOWN',
      };
    }
    return { kind: 'absent' };
  }

  const expected = createHmac('sha256', options.secret)
    .update(payload)
    .digest('hex');
  if (!equalHex(expected, signature)) {
    return { kind: 'invalid', why: 'firma' };
  }

  let passport: unknown;
  try {
    passport = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return { kind: 'invalid', why: 'formato' };
  }
  if (!isRecord(passport) || passport.version !== 1) {
    return { kind: 'invalid', why: 'versión' };
  }
  if (passport.capability !== RECEIPT_CAPABILITY) {
    return { kind: 'invalid', why: 'capacidad' };
  }
  if (
    typeof passport.verificationId !== 'string' ||
    passport.verificationId === ''
  ) {
    return { kind: 'invalid', why: 'id' };
  }
  const conversation = first(headers[CONVERSATION_ID_HEADER]);
  if (!conversation || passport.conversationId !== conversation) {
    return { kind: 'invalid', why: 'conversación' };
  }
  const expiresAt =
    typeof passport.expiresAt === 'string'
      ? Date.parse(passport.expiresAt)
      : NaN;
  if (
    !Number.isFinite(expiresAt) ||
    expiresAt <= (options.now ?? new Date()).getTime()
  ) {
    return { kind: 'invalid', why: 'vencido' };
  }
  if (passport.verdict !== 'VALID' && passport.verdict !== 'NEEDS_REVIEW') {
    return { kind: 'invalid', why: 'veredicto' };
  }

  return {
    kind: 'verified',
    verificationId: passport.verificationId,
    verdict: passport.verdict,
    confidence:
      typeof passport.confidence === 'number' ? passport.confidence : null,
    reasonCodes: Array.isArray(passport.reasonCodes)
      ? passport.reasonCodes.filter(
          (code): code is string => typeof code === 'string',
        )
      : [],
    fields: scalarFields(passport.fields),
    issuedAt: typeof passport.issuedAt === 'string' ? passport.issuedAt : '',
  };
}

export interface DepositVerificationData {
  conduitVerificationId: string | null;
  verificationStatus:
    'VERIFIED' | 'NEEDS_REVIEW' | 'UNVERIFIED' | 'ABSENT' | 'INVALID_PASSPORT';
  verificationData: Record<string, unknown> | null;
}

/** Lo que se guarda en el depósito; nunca cambia su estado (siempre pendiente de revisión). */
export function depositVerificationOf(
  reading: PassportReading,
): DepositVerificationData {
  switch (reading.kind) {
    case 'verified':
      return {
        conduitVerificationId: reading.verificationId,
        verificationStatus:
          reading.verdict === 'VALID' ? 'VERIFIED' : 'NEEDS_REVIEW',
        verificationData: {
          verdict: reading.verdict,
          confidence: reading.confidence,
          reasonCodes: reading.reasonCodes,
          fields: reading.fields,
          issuedAt: reading.issuedAt,
        },
      };
    case 'unverified':
      return {
        conduitVerificationId: null,
        verificationStatus: 'UNVERIFIED',
        verificationData: { reason: reading.reason },
      };
    case 'invalid':
      return {
        conduitVerificationId: null,
        verificationStatus: 'INVALID_PASSPORT',
        verificationData: { why: reading.why },
      };
    case 'absent':
      return {
        conduitVerificationId: null,
        verificationStatus: 'ABSENT',
        verificationData: null,
      };
  }
}
