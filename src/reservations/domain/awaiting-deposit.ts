import { Prisma, ReservationStatus } from '@prisma/client';

/**
 * "Espera abono" ya no es solo un estado: una cita confirmada al agendar
 * también puede estar sin abono. Se deduce de sus registros de abono para no
 * depender del estado de la cita.
 *
 * - PENDIENTE_DEPOSITO (flujo anterior), o
 * - CONFIRMADA futura sin abono confirmado, sin abono cubriéndola, sin crédito
 *   aplicado y de una clienta que no está exenta.
 */
export function awaitingDepositWhere(
  now: Date,
  approvalRequired = true,
): Prisma.ReservationWhereInput {
  // Con la aprobación requerida solo espera abono lo que está PENDIENTE_DEPOSITO.
  if (approvalRequired) return { status: ReservationStatus.PENDIENTE_DEPOSITO };
  return {
    OR: [
      { status: ReservationStatus.PENDIENTE_DEPOSITO },
      {
        status: ReservationStatus.CONFIRMADA,
        scheduledStart: { gt: now },
        coveredByDepositId: null,
        deposit: { none: { status: 'CONFIRMADO' } },
        appliedDeposits: { none: {} },
        client: { depositExempt: false },
      },
    ],
  };
}

export interface ProofTarget {
  status: ReservationStatus | null | undefined;
  scheduledStart: Date | null | undefined;
}

/**
 * ¿Se le puede registrar un comprobante? Las que esperan abono por estado y
 * las confirmadas que aún no empiezan (el comprobante es dato de consulta).
 */
export function acceptsProofByStatus(
  target: ProofTarget,
  approvalRequired: boolean,
  now: Date = new Date(),
): boolean {
  if (target.status === ReservationStatus.PENDIENTE_DEPOSITO) return true;
  if (approvalRequired) return false;
  return (
    target.status === ReservationStatus.CONFIRMADA &&
    !!target.scheduledStart &&
    target.scheduledStart.getTime() > now.getTime()
  );
}
