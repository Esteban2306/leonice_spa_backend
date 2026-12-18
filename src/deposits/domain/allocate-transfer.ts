/**
 * Una misma conversación: las citas agendadas con menos de esto de diferencia.
 * Un comprobante solo puede pagar varias citas si se agendaron juntas; no hay
 * un identificador de conversación en la cita, así que esta ventana la define.
 */
export const SAME_CONVERSATION_WINDOW_MS = 2 * 60 * 60_000;

/**
 * Reparte una transferencia entre las citas que paga. Cada cita independiente
 * (o combinación) recibe su propio abono: con una transferencia de 200 y un
 * anticipo mínimo de 35, se pueden pagar hasta 5 citas; si solo hay 2 pendientes,
 * cada una recibe 100.
 *
 * Los montos van en miles de COP con dos decimales. El reparto es en centésimas
 * enteras para que la suma sea exacta; el sobrante va a la primera cita.
 */
export function allocateTransfer(
  amount: number,
  minimum: number,
  unitCount: number,
): number[] {
  if (amount <= 0 || minimum <= 0 || unitCount <= 0) return [];
  const covered = Math.min(Math.floor(amount / minimum), unitCount);
  if (covered <= 0) return [];
  const totalCents = Math.round(amount * 100);
  const baseCents = Math.floor(totalCents / covered);
  const remainder = totalCents - baseCents * covered;
  return Array.from(
    { length: covered },
    (_, i) => (baseCents + (i === 0 ? remainder : 0)) / 100,
  );
}

/** Cuántas citas independientes cubre una transferencia, como máximo. */
export function coveredUnits(amount: number, minimum: number): number {
  if (amount <= 0 || minimum <= 0) return 0;
  return Math.floor(amount / minimum);
}
