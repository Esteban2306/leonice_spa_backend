import { toDepositVerificationView } from './deposit-verification.view';

describe('toDepositVerificationView', () => {
  it('sin estado no hay verificación', () => {
    expect(toDepositVerificationView(null, null)).toBeNull();
  });

  it('expone solo lo leído y los códigos', () => {
    expect(
      toDepositVerificationView('NEEDS_REVIEW', {
        reasonCodes: ['AMOUNT_GTE_FAILED', 7],
        fields: {
          amount: 30000,
          recipient: 'Leonice',
          reference: 'R1',
          date: '2026-12-17',
        },
        secret: 'x',
      }),
    ).toEqual({
      status: 'NEEDS_REVIEW',
      reasonCodes: ['AMOUNT_GTE_FAILED'],
      readAmount: 30000,
      readDestination: 'Leonice',
      readReference: 'R1',
      readDate: '2026-12-17',
    });
  });

  it('tolera datos ausentes o con otra forma', () => {
    expect(
      toDepositVerificationView('UNVERIFIED', { reason: 'ANALYSIS_ERROR' }),
    ).toEqual({
      status: 'UNVERIFIED',
      reasonCodes: [],
      readAmount: null,
      readDestination: null,
      readReference: null,
      readDate: null,
    });
  });
});
