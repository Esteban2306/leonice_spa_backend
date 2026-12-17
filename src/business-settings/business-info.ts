import { describeSpecialHours, type SpecialHoursRow } from './special-hours';

export const BUSINESS_DAY_NAMES = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
] as const;

export const DEPOSIT_DEADLINE_TEXT =
  'Envíanos la foto del comprobante por aquí cuando puedas.';

/** La regla de tiempo del anticipo, tal como se le explica a la clienta y queda en las políticas. */
export function slotHoldRuleText(
  slotHoldHours: number,
  pendingCancelHours: number,
): string {
  return `Al agendar, tu horario queda apartado ${slotHoldHours} horas mientras envías el comprobante del abono. Pasadas esas ${slotHoldHours} horas el horario se libera y otra persona puede tomarlo, pero tu cita sigue registrada y aún puedes enviar el comprobante: si el horario sigue libre, queda confirmada; si ya lo tomaron, el equipo te ayuda a elegir otro. Si no llega el comprobante en ${pendingCancelHours} horas desde que agendaste (o antes de la hora de la cita, si esta es más pronto), la cita no se confirma y debes volver a agendar. Si ya enviaste el comprobante, no se cancela mientras lo revisamos.`;
}

export interface BusinessSettingsRow {
  slotHoldEnabled?: boolean;
  slotHoldHours?: number;
  pendingCancelHours?: number;
  depositAmount: number | null;
  depositInstructions: string | null;
  depositPolicy: string | null;
  cancellationPolicy: string | null;
  address: string | null;
  additionalInfo: string | null;
  assessmentOffer: string | null;
  nailsContactPhone: string | null;
  lashBrowContactPhone: string | null;
}

export interface ActiveEventRow {
  name: string;
  description: string;
  prizes: string | null;
  endsAt: Date;
}

const EVENT_END_FORMAT = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: 'numeric',
  month: 'long',
});

export function eventUntilText(endsAt: Date): string {
  return `hasta el ${EVENT_END_FORMAT.format(endsAt)}`;
}

export interface OperatingWindowRow {
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
}

export function minutesToClock(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const suffix = h < 12 ? 'a. m.' : 'p. m.';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/**
 * Enlace de un toque al chat de otra agenda, con el mensaje ya escrito.
 * Con "+" el número se respeta tal cual (internacional). Sin "+" solo se
 * acepta un celular colombiano: 10 dígitos que empiezan por 3 (se antepone
 * 57) o 12 dígitos que empiezan por 57. Cualquier otra cosa (un fijo, un
 * número incompleto) devuelve null: mejor no redirigir que mandar a un
 * enlace roto.
 */
export function whatsappLink(
  phone: string | null | undefined,
  message: string,
): string | null {
  const raw = (phone ?? '').trim();
  const digits = raw.replace(/\D/g, '');
  let international: string | null = null;
  if (raw.startsWith('+')) {
    international = digits.length >= 8 && digits.length <= 15 ? digits : null;
  } else if (digits.length === 10 && digits.startsWith('3')) {
    international = `57${digits}`;
  } else if (digits.length === 12 && digits.startsWith('57')) {
    international = digits;
  }
  return international
    ? `https://wa.me/${international}?text=${encodeURIComponent(message)}`
    : null;
}

export const NAILS_REDIRECT_MESSAGE = 'Hola, quiero información y agendar uñas';
export const LASH_BROW_REDIRECT_MESSAGE =
  'Hola, quiero información y agendar cejas o pestañas';

export function buildBotBusinessInfo(
  settings: BusinessSettingsRow,
  windows: readonly OperatingWindowRow[],
  events: readonly ActiveEventRow[] = [],
  specialHours: readonly SpecialHoursRow[] = [],
) {
  const weeklySchedule = BUSINESS_DAY_NAMES.map((day, dayOfWeek) => {
    const ranges = windows
      .filter((w) => w.dayOfWeek === dayOfWeek)
      .map(
        (w) =>
          `${minutesToClock(w.startMinute)} a ${minutesToClock(w.endMinute)}`,
      );
    return { day, hours: ranges.length ? ranges.join(' y ') : 'cerrado' };
  });

  const holdRule = settings.slotHoldEnabled
    ? slotHoldRuleText(
        settings.slotHoldHours ?? 12,
        settings.pendingCancelHours ?? 36,
      )
    : null;

  return {
    depositAmount: settings.depositAmount,
    depositAmountCop:
      settings.depositAmount != null ? settings.depositAmount * 1000 : null,
    depositInstructions: settings.depositInstructions,
    depositPolicy:
      [settings.depositPolicy, holdRule]
        .filter((part): part is string => !!part?.trim())
        .join(' ') || null,
    depositDeadline: holdRule ?? DEPOSIT_DEADLINE_TEXT,
    cancellationPolicy: settings.cancellationPolicy,
    address: settings.address,
    additionalInfo: settings.additionalInfo,
    assessmentOffer: settings.assessmentOffer?.trim() || null,
    nailsAgendaLink: whatsappLink(
      settings.nailsContactPhone,
      NAILS_REDIRECT_MESSAGE,
    ),
    lashBrowAgendaLink: whatsappLink(
      settings.lashBrowContactPhone,
      LASH_BROW_REDIRECT_MESSAGE,
    ),
    timeZone: 'America/Bogota',
    weeklySchedule,
    specialHours: describeSpecialHours(specialHours),
    activeEvents: events.map((event) => ({
      name: event.name,
      description: event.description,
      prizes: event.prizes,
      until: eventUntilText(event.endsAt),
    })),
  };
}

export type BotBusinessInfo = ReturnType<typeof buildBotBusinessInfo>;

export const BUSINESS_INFO_EVENT = 'business.info.updated';

export function businessInfoEventPayload(info: BotBusinessInfo) {
  const peso = (cop: number | null) =>
    cop == null ? '' : `$${cop.toLocaleString('es-CO')}`;
  return {
    deposit_amount: peso(info.depositAmountCop),
    deposit_instructions: info.depositInstructions ?? '',
    deposit_policy: info.depositPolicy ?? '',
    deposit_deadline: info.depositDeadline,
    cancellation_policy: info.cancellationPolicy ?? '',
    address: info.address ?? '',
    additional_info: info.additionalInfo ?? '',
    assessment_offer: info.assessmentOffer ?? '',
    nails_agenda: info.nailsAgendaLink ?? '',
    lash_brow_agenda: info.lashBrowAgendaLink ?? '',
    schedule: info.weeklySchedule.map((d) => `${d.day} ${d.hours}`).join('; '),
    special_hours: info.specialHours,
    active_events: info.activeEvents
      .map(
        (event) =>
          `${event.name} (${event.until}): ${event.description}${event.prizes ? ` Premios: ${event.prizes}` : ''}`,
      )
      .join(' | '),
  };
}

export const BUSINESS_INFO_MAPPING_RULES: Record<string, string> = {
  deposit_amount: 'negocio.anticipo',
  deposit_instructions: 'negocio.como_pagar_anticipo',
  deposit_policy: 'negocio.politica_anticipo',
  deposit_deadline: 'negocio.plazo_anticipo',
  cancellation_policy: 'negocio.politica_cancelacion',
  address: 'negocio.direccion',
  additional_info: 'negocio.informacion_adicional',
  assessment_offer: 'negocio.valoracion',
  nails_agenda: 'negocio.agendaunas',
  lash_brow_agenda: 'negocio.agendacejas',
  schedule: 'negocio.horario',
  special_hours: 'negocio.horarios_especiales',
  active_events: 'negocio.eventos_vigentes',
};
