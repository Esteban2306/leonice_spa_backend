import { toBogotaIso, withLocalTimes } from './bot-reservation-view';

describe('citas próximas para el bot, en hora de Bogotá', () => {
  it('14:00 UTC es la 9:00 a. m. de Bogotá, no las 2:00 p. m.', () => {
    expect(toBogotaIso(new Date('2026-12-09T14:00:00.000Z'))).toBe(
      '2026-12-09T09:00:00-05:00',
    );
  });

  it('pasada la medianoche UTC el día local sigue siendo el anterior', () => {
    expect(toBogotaIso(new Date('2026-12-10T03:30:00.000Z'))).toBe(
      '2026-12-09T22:30:00-05:00',
    );
  });

  it('reescribe inicio y fin y añade fecha y hora ya redactadas, sin perder los demás campos', () => {
    const result = withLocalTimes({
      days: [
        {
          date: '2026-12-09',
          reservations: [
            {
              reservationId: 'r1',
              treatmentId: 't1',
              scheduledStart: new Date('2026-12-09T14:00:00.000Z'),
              scheduledEnd: new Date('2026-12-09T16:00:00.000Z'),
              status: 'CONFIRMADA',
            },
          ],
        },
      ],
    });
    const [reservation] = result.days[0].reservations;
    expect(reservation.scheduledStart).toBe('2026-12-09T09:00:00-05:00');
    expect(reservation.scheduledEnd).toBe('2026-12-09T11:00:00-05:00');
    expect(reservation.fecha).toBe('miércoles 9 de diciembre');
    expect(reservation.hora).toMatch(/^09:00/);
    expect(reservation.reservationId).toBe('r1');
    expect(reservation.treatmentId).toBe('t1');
    expect(reservation.status).toBe('CONFIRMADA');
    expect(result.days[0].date).toBe('2026-12-09');
  });
});
