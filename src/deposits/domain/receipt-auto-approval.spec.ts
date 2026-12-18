import {
  evaluateReceiptAutoApproval,
  type AutoApprovalInput,
} from './receipt-auto-approval';

const now = new Date('2026-12-17T15:00:00-05:00');

const valid = (
  overrides: Partial<AutoApprovalInput> = {},
): AutoApprovalInput => ({
  verificationStatus: 'VERIFIED',
  verificationData: {
    reasonCodes: [],
    fields: { amount: 35000, date: '2026-12-16', destination: '3001234567' },
  },
  minimumCop: 35000,
  instructions: 'Nequi 300 123 4567 a nombre de Leonice',
  now,
  ...overrides,
});

const withFields = (fields: Record<string, unknown>) =>
  valid({ verificationData: { reasonCodes: [], fields } });

describe('evaluateReceiptAutoApproval', () => {
  it('aprueba un comprobante verificado que pasa los tres filtros', () => {
    expect(evaluateReceiptAutoApproval(valid())).toEqual({
      approved: true,
      amount: 35000,
    });
  });

  it('acepta un monto mayor al mínimo y un comprobante de hoy o de hace 3 días', () => {
    expect(
      evaluateReceiptAutoApproval(
        withFields({
          amount: 50000,
          date: '2026-12-17',
          destination: '3001234567',
        }),
      ).approved,
    ).toBe(true);
    expect(
      evaluateReceiptAutoApproval(
        withFields({
          amount: 35000,
          date: '2026-12-14',
          destination: '3001234567',
        }),
      ).approved,
    ).toBe(true);
  });

  it.each([
    ['sin verificar', { verificationStatus: 'NEEDS_REVIEW' }, 'NOT_VERIFIED'],
    ['sin pasaporte', { verificationStatus: 'ABSENT' }, 'NOT_VERIFIED'],
    [
      'sin datos',
      { verificationStatus: null, verificationData: null },
      'NOT_VERIFIED',
    ],
  ])('no aprueba %s', (_name, override, failure) => {
    const decision = evaluateReceiptAutoApproval(valid(override));
    expect(decision).toMatchObject({ approved: false });
    expect(decision.approved === false && decision.failures).toContain(failure);
  });

  it('no aprueba un monto menor al anticipo mínimo', () => {
    expect(
      evaluateReceiptAutoApproval(
        withFields({
          amount: 34999,
          date: '2026-12-17',
          destination: '3001234567',
        }),
      ),
    ).toEqual({ approved: false, failures: ['AMOUNT_BELOW_MINIMUM'] });
  });

  it('no aprueba sin anticipo mínimo configurado', () => {
    expect(evaluateReceiptAutoApproval(valid({ minimumCop: null }))).toEqual({
      approved: false,
      failures: ['AMOUNT_BELOW_MINIMUM'],
    });
  });

  it('no aprueba un comprobante de hace más de 3 días ni uno con fecha futura', () => {
    expect(
      evaluateReceiptAutoApproval(
        withFields({
          amount: 35000,
          date: '2026-12-13',
          destination: '3001234567',
        }),
      ),
    ).toEqual({ approved: false, failures: ['DATE_TOO_OLD'] });
    expect(
      evaluateReceiptAutoApproval(
        withFields({
          amount: 35000,
          date: '2026-12-19',
          destination: '3001234567',
        }),
      ),
    ).toEqual({ approved: false, failures: ['DATE_IN_FUTURE'] });
  });

  it('no aprueba sin fecha, sin monto o sin cuenta legibles', () => {
    expect(
      evaluateReceiptAutoApproval(withFields({ destination: '3001234567' })),
    ).toEqual({
      approved: false,
      failures: ['AMOUNT_UNKNOWN', 'DATE_UNKNOWN'],
    });
    expect(
      evaluateReceiptAutoApproval(
        withFields({ amount: 35000, date: '2026-12-17' }),
      ),
    ).toEqual({ approved: false, failures: ['ACCOUNT_UNKNOWN'] });
  });

  it('no aprueba una cuenta distinta a la de las instrucciones', () => {
    expect(
      evaluateReceiptAutoApproval(
        withFields({
          amount: 35000,
          date: '2026-12-17',
          destination: '3109999999',
        }),
      ),
    ).toEqual({ approved: false, failures: ['ACCOUNT_MISMATCH'] });
    expect(evaluateReceiptAutoApproval(valid({ instructions: null }))).toEqual({
      approved: false,
      failures: ['ACCOUNT_MISMATCH'],
    });
  });

  it('acepta la cuenta con indicativo del país', () => {
    expect(
      evaluateReceiptAutoApproval(
        withFields({
          amount: 35000,
          date: '2026-12-17',
          destination: '573001234567',
        }),
      ).approved,
    ).toBe(true);
  });

  it('cuenta los días con la fecha de Colombia, no la UTC', () => {
    const lateNight = new Date('2026-12-18T02:00:00Z'); // 17 dic 21:00 en Bogotá
    expect(
      evaluateReceiptAutoApproval(
        valid({
          now: lateNight,
          verificationData: {
            fields: {
              amount: 35000,
              date: '2026-12-14',
              destination: '3001234567',
            },
          },
        }),
      ).approved,
    ).toBe(true);
  });
});
