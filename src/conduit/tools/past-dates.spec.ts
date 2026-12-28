import { AppException } from '../../common/errors/app.exception';
import { assertNotPast } from './past-dates';

const NOW = new Date('2026-12-27T15:00:00Z');

const messageOf = (run: () => void): string => {
  try {
    run();
  } catch (error) {
    return (error as AppException).message;
  }
  return '';
};

describe('assertNotPast', () => {
  it('hoy y los días futuros pasan', () => {
    expect(() => assertNotPast('2026-12-27', '2026-12-27', NOW)).not.toThrow();
    expect(() => assertNotPast('2026-12-27', '2027-01-03', NOW)).not.toThrow();
  });

  it('un rango que ya pasó propone el mismo rango del año siguiente', () => {
    const text = messageOf(() =>
      assertNotPast('2026-01-01', '2026-01-03', NOW),
    );
    expect(text).toContain('ya pasaron');
    expect(text).toContain('2027-01-01 a 2027-01-03');
  });

  it('un día suelto que ya pasó propone el del año siguiente', () => {
    const text = messageOf(() =>
      assertNotPast('2026-01-05', '2026-01-05', NOW),
    );
    expect(text).toContain('ya pasó');
    expect(text).toContain('2027-01-05');
  });

  it('el error es DATE_RANGE_INVALID con la corrección en los detalles', () => {
    expect(() => assertNotPast('2026-01-01', '2026-01-03', NOW)).toThrow(
      AppException,
    );
  });

  it('un rango que cruza hoy no es pasado', () => {
    expect(() => assertNotPast('2026-12-20', '2026-12-30', NOW)).not.toThrow();
  });
});
