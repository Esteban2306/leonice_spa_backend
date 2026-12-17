import { ReservationStatus } from '@prisma/client';
import {
  buildCustomerConfirmation,
  buildRescheduleConfirmation,
} from './reservation-customer-confirmation';

// 2026-12-04 15:00 UTC = viernes 4 de diciembre, 10:00 a. m. en Bogotá.
const start = new Date('2026-12-04T15:00:00Z');
const end = new Date('2026-12-04T17:00:00Z');
const seg = (over = {}) => ({
  treatmentName: 'Hidratación',
  scheduledStart: start,
  scheduledEnd: end,
  wasAdjusted: false,
  ...over,
});

describe('buildCustomerConfirmation', () => {
  it('cita propia pendiente de abono: fecha, hora y estado, sin literales internos', () => {
    const text = buildCustomerConfirmation({
      segments: [seg()],
      status: ReservationStatus.PENDIENTE_DEPOSITO,
    });
    expect(text).toContain(
      'Tu cita de Hidratación quedó para el viernes 4 de diciembre',
    );
    expect(text).toMatch(/10:00/);
    expect(text).toContain('pendiente del abono');
    expect(text).not.toMatch(/PENDIENTE_DEPOSITO|not_found|undefined/);
  });

  it('cita confirmada', () => {
    expect(
      buildCustomerConfirmation({
        segments: [seg()],
        status: ReservationStatus.CONFIRMADA,
      }),
    ).toContain('Queda confirmada.');
  });

  it('confirmada al agendar pero sin abono: queda agendada y pide el abono', () => {
    const text = buildCustomerConfirmation({
      segments: [seg()],
      status: ReservationStatus.CONFIRMADA,
      depositDue: true,
    });
    expect(text).toContain('Queda agendada. Para asegurarla, envía el abono.');
    expect(text).not.toContain('Queda confirmada');
  });

  it('para una tercera persona nombra a quién es y no dice "tu cita"', () => {
    const text = buildCustomerConfirmation({
      segments: [seg()],
      status: ReservationStatus.PENDIENTE_DEPOSITO,
      dependentName: 'Ana María Pardo',
    });
    expect(text).toContain('La cita de Ana de Hidratación');
    expect(text).not.toContain('Tu cita');
  });

  it('con horario ajustado incluye el motivo', () => {
    const text = buildCustomerConfirmation({
      segments: [
        seg({ wasAdjusted: true, adjustmentReason: 'se ajustó por otra cita' }),
      ],
      status: ReservationStatus.CONFIRMADA,
    });
    expect(text).toContain('(se ajustó por otra cita)');
  });

  it('combo a la misma hora', () => {
    const text = buildCustomerConfirmation({
      segments: [seg(), seg({ treatmentName: 'Alisado' })],
      status: ReservationStatus.CONFIRMADA,
    });
    expect(text).toContain('Tu combo quedó para el viernes 4 de diciembre');
    expect(text).toContain('Hidratación (hasta las');
    expect(text).toContain(' y Alisado (hasta las');
  });

  it('servicios seguidos', () => {
    const text = buildCustomerConfirmation({
      segments: [
        seg(),
        seg({
          treatmentName: 'Alisado',
          scheduledStart: end,
          scheduledEnd: new Date('2026-12-04T18:00:00Z'),
        }),
      ],
      status: ReservationStatus.CONFIRMADA,
      dependentName: 'Sofi',
    });
    expect(text).toContain('La cita de Sofi quedó organizada así');
  });

  it('nunca duplica el punto de "a. m."', () => {
    const texts = [
      buildCustomerConfirmation({
        segments: [seg()],
        status: ReservationStatus.CONFIRMADA,
      }),
      buildRescheduleConfirmation({
        scheduledStart: start,
        status: ReservationStatus.CONFIRMADA,
        forDependent: false,
      }),
    ];
    for (const t of texts) expect(t).not.toMatch(/\.\./);
  });

  it('no menciona promociones ni precios y cabe en el tope de Conduit', () => {
    const text = buildCustomerConfirmation({
      segments: [seg()],
      status: ReservationStatus.PENDIENTE_DEPOSITO,
    });
    expect(text).not.toMatch(/promo|descuento|\$/i);
    expect(text.length).toBeLessThanOrEqual(700);
  });
});

describe('buildRescheduleConfirmation', () => {
  it('confirma el nuevo horario', () => {
    expect(
      buildRescheduleConfirmation({
        scheduledStart: start,
        status: ReservationStatus.CONFIRMADA,
        forDependent: false,
      }),
    ).toMatch(
      /^Tu cita se movió para el viernes 4 de diciembre a las .*10:00.*Queda confirmada\.$/,
    );
  });

  it('para una tercera no dice "tu"', () => {
    expect(
      buildRescheduleConfirmation({
        scheduledStart: start,
        status: ReservationStatus.CONFIRMADA,
        forDependent: true,
      }),
    ).toMatch(/^La cita se movió/);
  });
});
