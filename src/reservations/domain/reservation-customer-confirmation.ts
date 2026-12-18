import { ReservationStatus } from '@prisma/client';
import { formatLocalTime } from './format-local-time';
import type { BookedSegmentSummary } from './reservation-booking-summary';

/**
 * Texto con el que Conduit confirma a la clienta un efecto que ya ocurrió. Lo
 * redacta el negocio (fechas, zona horaria, estado y para quién es la cita) y
 * el servidor lo envía tal cual: el modelo no lo escribe. Sin precios ni
 * promociones: el siguiente paso (abono, comprobante) lo conduce el bot.
 */
export function formatLocalDate(date: Date): string {
  return date
    .toLocaleDateString('es-CO', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'America/Bogota',
    })
    .replace(',', '');
}

/** Cierra con punto sin duplicarlo ("a. m." ya termina en punto). */
const end = (text: string): string => (text.endsWith('.') ? text : `${text}.`);

const firstName = (name: string): string =>
  name.trim().split(/\s+/)[0] ?? name.trim();

export type DepositTimeLimits =
  | { slotHoldHours: number; pendingCancelHours: number }
  /** La cita empieza antes de que pase el cupo apartado: el comprobante vale hasta que empiece. */
  | { untilStart: true };

function statusSentence(
  status: ReservationStatus,
  limits?: DepositTimeLimits,
): string {
  switch (status) {
    case ReservationStatus.CONFIRMADA:
      return ' Queda confirmada.';
    case ReservationStatus.PENDIENTE_DEPOSITO:
      if (limits && 'untilStart' in limits) {
        return ' Queda pendiente del abono: envía el comprobante antes de que empiece la cita; si no llega a tiempo, la cita se cancela.';
      }
      return limits
        ? ` Queda pendiente del abono: tu horario queda apartado ${limits.slotHoldHours} horas y tienes ${limits.pendingCancelHours} horas para enviar el comprobante; si no llega a tiempo, la cita se cancela.`
        : ' Queda pendiente del abono para quedar confirmada.';
    case ReservationStatus.PENDIENTE_VALORACION:
      return ' Queda pendiente de la valoración.';
    default:
      return '';
  }
}

/** "Tu cita" para la clienta; "La cita de Ana" cuando es para una tercera persona. */
function owner(noun: 'cita' | 'combo', dependentName?: string | null): string {
  if (dependentName?.trim()) {
    return `${noun === 'cita' ? 'La cita' : 'El combo'} de ${firstName(dependentName)}`;
  }
  return noun === 'cita' ? 'Tu cita' : 'Tu combo';
}

export function buildCustomerConfirmation(input: {
  segments: BookedSegmentSummary[];
  status: ReservationStatus;
  dependentName?: string | null;
  /** Solo con el cupo con tiempo activo. */
  depositLimits?: DepositTimeLimits;
}): string {
  const { segments, status, dependentName, depositLimits } = input;
  const first = segments[0];
  const when = `el ${formatLocalDate(first.scheduledStart)} a las ${formatLocalTime(first.scheduledStart)}`;

  if (segments.length === 1) {
    const base = `${owner('cita', dependentName)} de ${first.treatmentName} quedó para ${when}`;
    const body = end(
      first.wasAdjusted ? `${base} (${first.adjustmentReason})` : base,
    );
    return `${body}${statusSentence(status, depositLimits)}`;
  }

  const start = first.scheduledStart.getTime();
  if (segments.every((s) => s.scheduledStart.getTime() === start)) {
    const parts = segments.map(
      (s) =>
        `${s.treatmentName} (hasta las ${formatLocalTime(s.scheduledEnd)})`,
    );
    return `${owner('combo', dependentName)} quedó para ${when}, con los servicios al mismo tiempo: ${parts.join(' y ')}.${statusSentence(status, depositLimits)}`;
  }

  const parts = segments.map(
    (s) =>
      `${s.treatmentName} de ${formatLocalTime(s.scheduledStart)} a ${formatLocalTime(s.scheduledEnd)}`,
  );
  return `${end(`${owner('cita', dependentName)} quedó organizada así el ${formatLocalDate(first.scheduledStart)}: ${parts.join(', ')}`)}${statusSentence(status, depositLimits)}`;
}

/** Reagendar: no hay nombre de tratamiento a mano; se confirma el nuevo horario. */
export function buildRescheduleConfirmation(input: {
  scheduledStart: Date;
  status: ReservationStatus;
  forDependent: boolean;
}): string {
  const subject = input.forDependent ? 'La cita' : 'Tu cita';
  return `${end(`${subject} se movió para el ${formatLocalDate(input.scheduledStart)} a las ${formatLocalTime(input.scheduledStart)}`)}${statusSentence(input.status)}`;
}
