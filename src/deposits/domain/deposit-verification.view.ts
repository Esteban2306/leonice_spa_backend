export interface DepositVerificationView {
  status: string;
  reasonCodes: string[];
  readAmount: number | null;
  readDestination: string | null;
  readReference: string | null;
  readDate: string | null;
}

const asString = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v : null;

const asNumber = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Lo que el panel ve de la verificación de imagen: sin firmas ni datos crudos. */
export function toDepositVerificationView(
  status: string | null,
  data: unknown,
): DepositVerificationView | null {
  if (!status) return null;
  const record =
    data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  const fields =
    record.fields && typeof record.fields === 'object'
      ? (record.fields as Record<string, unknown>)
      : {};
  return {
    status,
    reasonCodes: Array.isArray(record.reasonCodes)
      ? record.reasonCodes.filter((c): c is string => typeof c === 'string')
      : [],
    readAmount: asNumber(fields.amount),
    readDestination: asString(fields.destination) ?? asString(fields.recipient),
    readReference: asString(fields.reference),
    readDate: asString(fields.date),
  };
}
