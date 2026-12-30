import {
  DEPOSIT_PENDING_HINT,
  DEPOSIT_PENDING_MANY_HINT,
  NO_PENDING_HINT,
  RELEASED_HINT,
  depositHint,
  depositOutcomeHint,
} from './deposits-lookup.controller';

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

describe('depositHint', () => {
  const none = { candidates: [], releasedForMissingDeposit: null };

  it('sin nada pendiente, un pago ajeno al anticipo pasa a una persona en vez de pedir más datos', () => {
    const hint = depositHint(none, false);
    expect(hint).toBe(NO_PENDING_HINT);
    expect(hint).toContain('pasar_a_persona');
    expect(hint).toContain('no le pidas más datos');
    expect(hint).toContain('no le confirmes ni le niegues');
  });

  it('con un pedido de productos abierto no la manda a una persona: el pedido tiene su propio flujo', () => {
    expect(depositHint(none, true)).toBeNull();
  });

  it('una cita liberada o con anticipo pendiente conserva su propio hint', () => {
    expect(
      depositHint({ candidates: [{}], releasedForMissingDeposit: null }, false),
    ).toBe(DEPOSIT_PENDING_HINT);
    expect(
      depositHint(
        { candidates: [{}, {}], releasedForMissingDeposit: null },
        false,
      ),
    ).toBe(DEPOSIT_PENDING_MANY_HINT);
    expect(
      depositHint({ candidates: [], releasedForMissingDeposit: {} }, false),
    ).toBe(RELEASED_HINT);
  });

  it('no filtra códigos internos a la clienta', () => {
    expect(NO_PENDING_HINT).not.toMatch(/[A-Z]{3,}_[A-Z_]+|not_found/);
  });
});
