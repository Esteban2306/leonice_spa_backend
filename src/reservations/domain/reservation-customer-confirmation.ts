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

function statusSentence(status: ReservationStatus, depositDue = false): string {
  switch (status) {
    case ReservationStatus.CONFIRMADA:
      return depositDue
        ? ' Queda agendada. Para asegurarla, envía el abono.'
        : ' Queda confirmada.';
    case ReservationStatus.PENDIENTE_DEPOSITO:
      return ' Queda pendiente del abono para quedar confirmada.';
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
  /** Cita confirmada al agendar que todavía no tiene abono. */
  depositDue?: boolean;
}): string {
  const { segments, status, dependentName, depositDue } = input;
  const first = segments[0];
  const when = `el ${formatLocalDate(first.scheduledStart)} a las ${formatLocalTime(first.scheduledStart)}`;

  if (segments.length === 1) {
    const base = `${owner('cita', dependentName)} de ${first.treatmentName} quedó para ${when}`;
    const body = end(
      first.wasAdjusted ? `${base} (${first.adjustmentReason})` : base,
    );
    return `${body}${statusSentence(status, depositDue)}`;
  }

  const start = first.scheduledStart.getTime();
  if (segments.every((s) => s.scheduledStart.getTime() === start)) {
    const parts = segments.map(
      (s) =>
        `${s.treatmentName} (hasta las ${formatLocalTime(s.scheduledEnd)})`,
    );
    return `${owner('combo', dependentName)} quedó para ${when}, con los servicios al mismo tiempo: ${parts.join(' y ')}.${statusSentence(status, depositDue)}`;
  }

  const parts = segments.map(
    (s) =>
      `${s.treatmentName} de ${formatLocalTime(s.scheduledStart)} a ${formatLocalTime(s.scheduledEnd)}`,
  );
  return `${end(`${owner('cita', dependentName)} quedó organizada así el ${formatLocalDate(first.scheduledStart)}: ${parts.join(', ')}`)}${statusSentence(status, depositDue)}`;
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
