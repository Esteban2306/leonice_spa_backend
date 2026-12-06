import { formatLocalDate } from '../../reservations/domain/reservation-customer-confirmation';
import { formatLocalTime } from '../../reservations/domain/format-local-time';

/**
 * Colombia no tiene horario de verano: la hora local es siempre UTC-5. Mandar
 * el instante en UTC ("14:00Z") hacía que el modelo leyera 14:00 como la hora
 * de la cita cuando en Bogotá eran las 9:00 a. m.
 */
const BOGOTA_OFFSET_MS = 5 * 60 * 60 * 1000;

/** "2026-12-09T09:00:00-05:00": el mismo instante, escrito en hora de Bogotá. */
export function toBogotaIso(date: Date): string {
  return `${new Date(date.getTime() - BOGOTA_OFFSET_MS)
    .toISOString()
    .slice(0, 19)}-05:00`;
}

interface UpcomingReservation {
  scheduledStart: Date;
  scheduledEnd: Date;
}

/**
 * Citas próximas tal como las ve el bot: las horas en hora de Bogotá (con
 * su desfase) y, ya redactadas, `fecha` y `hora` para decirlas a la clienta
 * sin convertir nada.
 */
export function withLocalTimes<R extends UpcomingReservation>(upcoming: {
  days: Array<{ date: string; reservations: R[] }>;
}) {
  return {
    days: upcoming.days.map((day) => ({
      ...day,
      reservations: day.reservations.map((reservation) => ({
        ...reservation,
        scheduledStart: toBogotaIso(reservation.scheduledStart),
        scheduledEnd: toBogotaIso(reservation.scheduledEnd),
        fecha: formatLocalDate(reservation.scheduledStart),
        hora: formatLocalTime(reservation.scheduledStart),
      })),
    })),
  };
}
