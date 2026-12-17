import { ReservationStatus } from '@prisma/client';

/**
 * Estado con el que nace una cita. Sin aprobación de abono (o con una clienta
 * exenta) la cita nace confirmada; el comprobante queda como dato de consulta.
 */
export function resolveInitialStatus(input: {
  withoutDeposit: boolean;
  approvalRequired: boolean;
}): ReservationStatus {
  return input.withoutDeposit || !input.approvalRequired
    ? ReservationStatus.CONFIRMADA
    : ReservationStatus.PENDIENTE_DEPOSITO;
}
