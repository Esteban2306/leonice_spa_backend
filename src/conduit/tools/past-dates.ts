import { AppException } from '../../common/errors/app.exception';
import { bogotaDay } from './bot-treatment-view';

function nextYear(dayKey: string): string {
  const [year, rest] = [dayKey.slice(0, 4), dayKey.slice(4)];
  return `${Number(year) + 1}${rest}`;
}

/**
 * Un día que ya pasó nunca tiene cupo. Cuando el modelo escribe «enero» con el
 * año que termina, la agenda solo diría «demasiado pronto» y la clienta se
 * quedaría sin horarios: se devuelve un error claro con la corrección probable
 * (la misma fecha del año siguiente).
 */
export function assertNotPast(
  fromDay: string | undefined,
  toDay: string | undefined,
  now: Date = new Date(),
): void {
  const to = toDay ?? fromDay;
  if (!to) return;
  const from = fromDay ?? to;
  const today = bogotaDay(now);
  if (to >= today) return;
  const sameRange = from === to;
  throw new AppException('DATE_RANGE_INVALID', {
    message: sameRange
      ? `El día ${to} ya pasó (hoy es ${today}). Si la clienta se refiere a una fecha futura, usa ${nextYear(to)}.`
      : `Las fechas ${from} a ${to} ya pasaron (hoy es ${today}). Si la clienta se refiere a fechas futuras, usa ${nextYear(from)} a ${nextYear(to)}.`,
    details: {
      from,
      to,
      today,
      suggestedFrom: nextYear(from),
      suggestedTo: nextYear(to),
    },
  });
}
