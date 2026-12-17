import { ReservationStatus } from '@prisma/client';
import { resolveInitialStatus } from './initial-reservation-status';

describe('resolveInitialStatus', () => {
  it('con abono por pagar espera el comprobante', () => {
    expect(resolveInitialStatus({ withoutDeposit: false })).toBe(
      ReservationStatus.PENDIENTE_DEPOSITO,
    );
  });

  it('sin abono (exenta o creada desde el panel) nace confirmada', () => {
    expect(resolveInitialStatus({ withoutDeposit: true })).toBe(
      ReservationStatus.CONFIRMADA,
    );
  });
});
