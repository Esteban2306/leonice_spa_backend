import { depositOutcomeHint } from './deposits-lookup.controller';

describe('depositOutcomeHint', () => {
  it('sin citas confirmadas, el bot dice que el equipo revisa y no da el pago por hecho', () => {
    const hint = depositOutcomeHint(0);
    expect(hint).toContain('equipo lo revisará');
    expect(hint).toContain('nunca des el pago por confirmado');
  });

  it('con una cita confirmada, el bot lo celebra', () => {
    expect(depositOutcomeHint(1)).toContain('ya confirmó la cita');
  });

  it('con varias, avisa que cada una quedó con su abono', () => {
    const hint = depositOutcomeHint(2);
    expect(hint).toContain('2 citas');
    expect(hint).toContain('su propio abono');
  });

  it('no filtra códigos internos', () => {
    for (const n of [0, 1, 3]) {
      expect(depositOutcomeHint(n)).not.toMatch(
        /[A-Z]{3,}_[A-Z_]+|PENDIENTE|CONFIRMADO/,
      );
    }
  });
});
