import { allocateTransfer, coveredUnits } from './allocate-transfer';

describe('allocateTransfer', () => {
  it('200 mil para dos citas con mínimo de 35: 100 mil cada una', () => {
    expect(allocateTransfer(200, 35, 2)).toEqual([100, 100]);
  });

  it('cubre solo las citas que alcanza (70 con mínimo 35 y 3 citas)', () => {
    expect(allocateTransfer(70, 35, 3)).toEqual([35, 35]);
    expect(allocateTransfer(104, 35, 5)).toEqual([52, 52]);
    expect(allocateTransfer(104, 34, 5)).toEqual([34.68, 34.66, 34.66]);
  });

  it('una sola cita recibe todo el monto', () => {
    expect(allocateTransfer(35, 35, 1)).toEqual([35]);
    expect(allocateTransfer(200, 35, 1)).toEqual([200]);
  });

  it('el reparto suma exactamente el monto y cada cita llega al mínimo', () => {
    for (const [amount, min, n] of [
      [200, 35, 3],
      [100, 33, 3],
      [99.99, 33.33, 3],
    ] as const) {
      const parts = allocateTransfer(amount, min, n);
      const sum = parts.reduce((a, b) => a + Math.round(b * 100), 0);
      expect(sum).toBe(Math.round(amount * 100));
      for (const p of parts) expect(p).toBeGreaterThanOrEqual(min - 0.005);
    }
  });

  it('no cubre nada con un monto menor al mínimo o sin citas', () => {
    expect(allocateTransfer(34, 35, 2)).toEqual([]);
    expect(allocateTransfer(200, 35, 0)).toEqual([]);
    expect(coveredUnits(34, 35)).toBe(0);
    expect(coveredUnits(200, 35)).toBe(5);
  });
});
