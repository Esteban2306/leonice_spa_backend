import { ReservationStatus } from '@prisma/client';

/**
 * Estado con el que nace una cita. Sin abono (clienta exenta o cita creada por
 * el equipo desde el panel) nace confirmada; el resto espera un abono válido.
 */
export function resolveInitialStatus(input: {
  withoutDeposit: boolean;
}): ReservationStatus {
  return input.withoutDeposit
    ? ReservationStatus.CONFIRMADA
    : ReservationStatus.PENDIENTE_DEPOSITO;
}
