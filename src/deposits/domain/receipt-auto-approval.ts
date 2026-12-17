import { toDepositVerificationView } from './deposit-verification.view';

/** Antigüedad máxima del comprobante, en días. */
export const RECEIPT_MAX_AGE_DAYS = 3;

export type AutoApprovalFailure =
  | 'NOT_VERIFIED'
  | 'AMOUNT_UNKNOWN'
  | 'AMOUNT_BELOW_MINIMUM'
  | 'DATE_UNKNOWN'
  | 'DATE_TOO_OLD'
  | 'DATE_IN_FUTURE'
  | 'ACCOUNT_UNKNOWN'
  | 'ACCOUNT_MISMATCH';

export type AutoApprovalDecision =
  | { approved: true; amount: number }
  | { approved: false; failures: AutoApprovalFailure[] };

export interface AutoApprovalInput {
  verificationStatus: string | null;
  verificationData: unknown;
  /** Anticipo mínimo en pesos; sin él no se puede comprobar el monto. */
  minimumCop: number | null;
  /** Texto con las cuentas donde la clienta debe pagar. */
  instructions: string | null;
  now: Date;
}

const TIME_ZONE = 'America/Bogota';
const DAY_MS = 86_400_000;

function localDateKey(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function dayNumber(key: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(key);
  if (!match) return null;
  return Math.floor(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / DAY_MS,
  );
}

const digitsOf = (text: string): string => text.replace(/\D/g, '');

/** ¿La cuenta leída está entre las que indican las instrucciones de pago? */
function accountMatches(destination: string, instructions: string): boolean {
  const wanted = digitsOf(destination);
  if (wanted.length < 6) return false;
  const known = instructions
    .split(/[^\d\s.\-()]+/)
    .map(digitsOf)
    .filter((d) => d.length >= 6);
  const candidates = new Set([wanted]);
  if (wanted.length > 10 && wanted.startsWith('57')) {
    candidates.add(wanted.slice(2));
  }
  return known.some((k) =>
    [...candidates].some((c) => k === c || k.endsWith(c) || c.endsWith(k)),
  );
}

/**
 * ¿Se confirma sola la cita con este comprobante? Solo si Conduit lo verificó
 * y además se cumplen los tres filtros del negocio: monto igual o mayor al
 * anticipo mínimo, comprobante de máximo 3 días y cuenta destino correcta.
 */
export function evaluateReceiptAutoApproval(
  input: AutoApprovalInput,
): AutoApprovalDecision {
  const failures: AutoApprovalFailure[] = [];
  const view = toDepositVerificationView(
    input.verificationStatus,
    input.verificationData,
  );

  if (!view || view.status !== 'VERIFIED') failures.push('NOT_VERIFIED');

  const amount = view?.readAmount ?? null;
  if (amount === null || amount <= 0) failures.push('AMOUNT_UNKNOWN');
  else if (input.minimumCop === null || amount < input.minimumCop) {
    failures.push('AMOUNT_BELOW_MINIMUM');
  }

  const receiptDay = view?.readDate ? dayNumber(view.readDate) : null;
  if (receiptDay === null) failures.push('DATE_UNKNOWN');
  else {
    const today = dayNumber(localDateKey(input.now)) as number;
    const age = today - receiptDay;
    if (age < 0) failures.push('DATE_IN_FUTURE');
    else if (age > RECEIPT_MAX_AGE_DAYS) failures.push('DATE_TOO_OLD');
  }

  if (!view?.readDestination) failures.push('ACCOUNT_UNKNOWN');
  else if (
    !input.instructions ||
    !accountMatches(view.readDestination, input.instructions)
  ) {
    failures.push('ACCOUNT_MISMATCH');
  }

  if (failures.length > 0 || amount === null) {
    return { approved: false, failures };
  }
  return { approved: true, amount };
}
