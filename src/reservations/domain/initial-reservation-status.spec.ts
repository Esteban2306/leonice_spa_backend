import { ReservationStatus } from '@prisma/client';
import { resolveInitialStatus } from './initial-reservation-status';

describe('resolveInitialStatus', () => {
  it('con aprobación requerida espera el abono', () => {
    expect(
      resolveInitialStatus({ withoutDeposit: false, approvalRequired: true }),
    ).toBe(ReservationStatus.PENDIENTE_DEPOSITO);
  });

  it('sin aprobación requerida nace confirmada', () => {
    expect(
      resolveInitialStatus({ withoutDeposit: false, approvalRequired: false }),
    ).toBe(ReservationStatus.CONFIRMADA);
  });

  it('una clienta exenta nace confirmada con cualquier ajuste', () => {
    expect(
      resolveInitialStatus({ withoutDeposit: true, approvalRequired: true }),
    ).toBe(ReservationStatus.CONFIRMADA);
  });
});
