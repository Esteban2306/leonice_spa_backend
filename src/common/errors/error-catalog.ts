import { HttpStatus } from '@nestjs/common';

export interface ErrorDefinition {
  readonly status: HttpStatus;
  readonly message: string;
}

const GENERIC = {
  VALIDATION_FAILED: {
    status: HttpStatus.BAD_REQUEST,
    message: 'La solicitud tiene datos inválidos.',
  },
  BAD_REQUEST: {
    status: HttpStatus.BAD_REQUEST,
    message: 'La solicitud no es válida.',
  },
  MALFORMED_JSON: {
    status: HttpStatus.BAD_REQUEST,
    message: 'El cuerpo de la solicitud no es un JSON válido.',
  },
  UNAUTHORIZED: {
    status: HttpStatus.UNAUTHORIZED,
    message: 'Debes iniciar sesión.',
  },
  FORBIDDEN: {
    status: HttpStatus.FORBIDDEN,
    message: 'No tienes permiso para realizar esta acción.',
  },
  CSRF_INVALID: {
    status: HttpStatus.FORBIDDEN,
    message: 'Token CSRF inválido o ausente. Recarga la sesión.',
  },
  NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'El recurso solicitado no existe.',
  },
  CONFLICT: {
    status: HttpStatus.CONFLICT,
    message: 'La operación entra en conflicto con el estado actual.',
  },
  UNIQUE_CONSTRAINT_VIOLATION: {
    status: HttpStatus.CONFLICT,
    message: 'Ya existe un registro con esos datos.',
  },
  PAYLOAD_TOO_LARGE: {
    status: HttpStatus.PAYLOAD_TOO_LARGE,
    message: 'El archivo o la solicitud es demasiado grande.',
  },
  UNSUPPORTED_MEDIA_TYPE: {
    status: HttpStatus.UNSUPPORTED_MEDIA_TYPE,
    message: 'El tipo de archivo no es compatible.',
  },
  DATE_RANGE_INVALID: {
    status: HttpStatus.BAD_REQUEST,
    message: 'El rango de fechas no es válido.',
  },
  RATE_LIMITED: {
    status: HttpStatus.TOO_MANY_REQUESTS,
    message: 'Demasiadas solicitudes. Intenta de nuevo en unos minutos.',
  },
  SERVICE_UNAVAILABLE: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: 'El servicio no está disponible en este momento.',
  },
  INTERNAL_ERROR: {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    message: 'Ocurrió un error inesperado. Intenta de nuevo.',
  },
} as const satisfies Record<string, ErrorDefinition>;

const PLACEMENT = {
  PLACEMENT_INVALID_RANGE: {
    status: HttpStatus.BAD_REQUEST,
    message: 'El rango de horas de la reserva no es válido.',
  },
  PLACEMENT_OUTSIDE_OPERATING_HOURS: {
    status: HttpStatus.BAD_REQUEST,
    message:
      'El horario solicitado está fuera del horario de atención del spa.',
  },
  PLACEMENT_IN_THE_PAST: {
    status: HttpStatus.CONFLICT,
    message: 'La fecha ya pasó. Elige un horario futuro.',
  },
  PLACEMENT_DUPLICATE_BOOKING: {
    status: HttpStatus.CONFLICT,
    message: 'Ese servicio ya está reservado para esta persona a esa hora.',
  },
  AVAILABILITY_NOT_CONSULTED: {
    status: HttpStatus.CONFLICT,
    message:
      'Antes de reservar consulta la disponibilidad de ese día con consultar_disponibilidad o disponibilidad_combo y confirma con la clienta un horario que devuelva.',
  },
  PLACEMENT_NO_SLOT_THAT_DAY: {
    status: HttpStatus.CONFLICT,
    message:
      'No hay horario disponible ese día, ni siquiera ajustando la hora. Intenta otro día.',
  },
  PLACEMENT_NO_CAPACITY: {
    status: HttpStatus.CONFLICT,
    message: 'Ya no hay cupo disponible para ese horario.',
  },
} as const satisfies Record<string, ErrorDefinition>;

const RESERVATION = {
  RESERVATION_INVALID_TRANSITION: {
    status: HttpStatus.CONFLICT,
    message: 'La reserva no puede pasar a ese estado desde su estado actual.',
  },
  RESERVATION_CONCURRENT_CHANGE: {
    status: HttpStatus.CONFLICT,
    message:
      'La reserva cambió de estado mientras se procesaba. Revisa su estado actual.',
  },
  RESERVATION_NOT_RESCHEDULABLE: {
    status: HttpStatus.CONFLICT,
    message:
      'Solo se pueden reagendar reservas pendientes de depósito o confirmadas.',
  },
  RESERVATION_RESCHEDULE_SAME_SLOT: {
    status: HttpStatus.CONFLICT,
    message: 'La reserva ya está en ese horario.',
  },
  RESERVATION_RESCHEDULE_CONCURRENT_CHANGE: {
    status: HttpStatus.CONFLICT,
    message:
      'La reserva cambió mientras se reagendaba. Revisa su estado actual.',
  },
  RESERVATION_NOT_REVIVABLE: {
    status: HttpStatus.CONFLICT,
    message: 'Solo se pueden revivir reservas canceladas por tiempo.',
  },
  RESERVATION_COMBO_NOT_REVIVABLE: {
    status: HttpStatus.CONFLICT,
    message: 'El combo no se puede revivir completo.',
  },
  RESERVATION_REVIVE_SLOT_IN_PAST: {
    status: HttpStatus.CONFLICT,
    message: 'El horario de la reserva ya pasó; reagéndala en su lugar.',
  },
  RESERVATION_REVIVE_OUTSIDE_OPERATING_HOURS: {
    status: HttpStatus.CONFLICT,
    message: 'El horario de la reserva quedó fuera del horario de atención.',
  },
  RESERVATION_REVIVE_NO_CAPACITY: {
    status: HttpStatus.CONFLICT,
    message: 'Ya no hay cupo en el horario original de la reserva.',
  },
  RESERVATION_REVIVE_DUPLICATE_BOOKING: {
    status: HttpStatus.CONFLICT,
    message: 'Esta persona ya tiene ese mismo servicio reservado a esa hora.',
  },
  RESERVATION_REVIVE_CONCURRENT_CHANGE: {
    status: HttpStatus.CONFLICT,
    message: 'La reserva cambió mientras se revivía. Revisa su estado actual.',
  },
  RESERVATION_NOT_OWNED: {
    status: HttpStatus.NOT_FOUND,
    message: 'No encontramos esa reserva para este cliente.',
  },
  RESERVATION_NOT_CANCELLABLE: {
    status: HttpStatus.CONFLICT,
    message:
      'Esta reserva ya no se puede cancelar (está en curso, finalizada o la cerró el spa).',
  },
  RESERVATION_CANCEL_TOO_LATE: {
    status: HttpStatus.CONFLICT,
    message: 'La cita ya empezó; no se puede cancelar. Comunícate con el spa.',
  },
  CANCELLATION_LINK_INVALID: {
    status: HttpStatus.NOT_FOUND,
    message: 'Este enlace de cancelación no es válido. Pide uno nuevo al spa.',
  },
  CANCELLATION_LINK_EXPIRED: {
    status: HttpStatus.GONE,
    message: 'Este enlace de cancelación ya venció. Comunícate con el spa.',
  },
  RESERVATION_CHECK_IN_NOT_TODAY: {
    status: HttpStatus.CONFLICT,
    message: 'El check-in solo se puede hacer el día de la cita.',
  },
  RESERVATION_CREDIT_COMMITTED_ELSEWHERE: {
    status: HttpStatus.CONFLICT,
    message:
      'El adelanto de esta reserva ya respalda otra reserva. No se puede atender sin descontarlo allí.',
  },
  PAYMENT_AMOUNT_MISMATCH: {
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    message:
      'Lo cobrado no coincide con el saldo pendiente. Revisa los montos antes de completar la cita.',
  },
  PAYMENT_ADVANCE_REQUIRED: {
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    message:
      'El anticipo de esta cita es compartido con otras reservas. Indica cuánto del anticipo corresponde a esta cita.',
  },
  PAYMENT_ADVANCE_NOT_EDITABLE: {
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    message:
      'El anticipo de esta cita ya está registrado y no se puede modificar al completarla.',
  },
  PENDING_DEPOSIT_LIMIT: {
    status: HttpStatus.CONFLICT,
    message:
      'Ya tienes citas esperando el abono. Envía el comprobante de una de ellas, o cancélala, para poder agendar otra.',
  },
  RESERVATION_SLOT_TAKEN: {
    status: HttpStatus.CONFLICT,
    message:
      'El cupo de esta cita ya lo tomó otra persona. Confírmala igualmente solo si quieres sobrecupo.',
  },
  CREDIT_ALREADY_APPLIED: {
    status: HttpStatus.CONFLICT,
    message:
      'El crédito del cliente se usó en otra reserva al mismo tiempo. Intenta de nuevo.',
  },
} as const satisfies Record<string, ErrorDefinition>;

const CLIENT = {
  CLIENT_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'El cliente no existe.',
  },
  CLIENT_HAS_ACTIVE_RESERVATIONS: {
    status: HttpStatus.CONFLICT,
    message:
      'La persona tiene reservas activas. Cancélalas o complétalas antes de eliminar sus datos.',
  },
  CLIENT_HAS_AVAILABLE_CREDIT: {
    status: HttpStatus.CONFLICT,
    message:
      'La persona tiene un anticipo disponible como crédito. Devuélvelo o aplícalo antes de eliminar sus datos.',
  },
  CLIENT_ALREADY_EXISTS: {
    status: HttpStatus.CONFLICT,
    message: 'Ya existe un cliente con ese teléfono.',
  },
  CLIENT_REQUIRED_FIELDS: {
    status: HttpStatus.BAD_REQUEST,
    message: 'El nombre es obligatorio para un cliente nuevo.',
  },
  CLIENT_SEARCH_TOO_SHORT: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Escribe al menos 2 caracteres o 4 dígitos para buscar.',
  },
  CLIENT_HEALTH_CONSENT_REQUIRED: {
    status: HttpStatus.CONFLICT,
    message:
      'El cliente no tiene consentimiento de datos de salud registrado. Regístralo antes de guardar alergias o embarazo.',
  },
  HAIR_PROFILE_MISSING: {
    status: HttpStatus.CONFLICT,
    message:
      'El cliente no tiene perfil capilar registrado. Regístralo antes de confirmarlo.',
  },
} as const satisfies Record<string, ErrorDefinition>;

const SCHEDULE = {
  SCHEDULE_EXCEPTION_INVALID_RANGE: {
    status: HttpStatus.BAD_REQUEST,
    message:
      'El rango de horas no es válido: indica inicio y fin (HH:mm) con el inicio antes del fin.',
  },
  SCHEDULE_EXCEPTION_IN_THE_PAST: {
    status: HttpStatus.CONFLICT,
    message: 'No se puede modificar el horario de un día que ya pasó.',
  },
  SCHEDULE_BASE_INVALID: {
    status: HttpStatus.BAD_REQUEST,
    message: 'El horario semanal tiene franjas inválidas o cruzadas.',
  },
  SCHEDULE_CHANGE_HAS_RESERVATIONS: {
    status: HttpStatus.CONFLICT,
    message:
      'Hay reservas dentro del horario que quieres cerrar. Reprográmalas o cancélalas y vuelve a intentarlo.',
  },
} as const satisfies Record<string, ErrorDefinition>;

const DEPOSIT = {
  DEPOSIT_AMOUNT_REQUIRED: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Debes indicar el monto que entregó el cliente.',
  },
  DEPOSIT_NOT_PENDING: {
    status: HttpStatus.CONFLICT,
    message: 'No hay un comprobante pendiente por aprobar en esta reserva.',
  },
  DEPOSIT_CONCURRENT_CHANGE: {
    status: HttpStatus.CONFLICT,
    message:
      'El comprobante cambió mientras se procesaba. Revisa su estado actual.',
  },
  DEPOSIT_PROOF_UPLOAD_FAILED: {
    status: HttpStatus.BAD_GATEWAY,
    message:
      'No pudimos guardar el comprobante. Intenta de nuevo en unos minutos.',
  },
  RESERVATION_PROOF_PENDING: {
    status: HttpStatus.CONFLICT,
    message:
      'La reserva tiene un comprobante pendiente de revisión y no se cancela por tiempo.',
  },
} as const satisfies Record<string, ErrorDefinition>;

const CONDUIT = {
  CONTACT_NOT_VERIFIED: {
    status: HttpStatus.FORBIDDEN,
    message:
      'No pudimos verificar el número de WhatsApp de este chat. Para gestionar reservas existentes usa el enlace de cancelación o pide hablar con una persona del equipo.',
  },
  CONTACT_MISMATCH: {
    status: HttpStatus.FORBIDDEN,
    message:
      'Por seguridad solo se pueden consultar o modificar las reservas del número que escribe.',
  },
  CONTACT_REQUIRED: {
    status: HttpStatus.FORBIDDEN,
    message:
      'No se recibió la identidad del chat. Por seguridad no se consultan ni modifican datos de clientes sin ella.',
  },
  CONTACT_DATA_BLOCKED: {
    status: HttpStatus.FORBIDDEN,
    message:
      'No es posible compartir esa información por este chat. Si necesitas ayuda, pide hablar con una persona del equipo.',
  },
  CONDUIT_UNAVAILABLE: {
    status: HttpStatus.BAD_GATEWAY,
    message:
      'El servicio de WhatsApp (Conduit) no respondió. Intenta de nuevo en unos minutos.',
  },
  CONDUIT_REQUEST_REJECTED: {
    status: HttpStatus.BAD_REQUEST,
    message: 'El servicio de WhatsApp (Conduit) rechazó la solicitud.',
  },
  CONDUIT_NOT_CONFIGURED: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message:
      'La integración con WhatsApp no está configurada en este servidor (faltan variables CONDUIT_*).',
  },
} as const satisfies Record<string, ErrorDefinition>;

const PRODUCT = {
  PRODUCT_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'Producto no encontrado.',
  },
  PRODUCT_ORDER_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'Pedido no encontrado.',
  },
  PRODUCT_ORDER_INVALID_STATUS: {
    status: HttpStatus.CONFLICT,
    message: 'El pedido no está en un estado que permita esta acción.',
  },
  PRODUCT_HAS_HISTORY: {
    status: HttpStatus.CONFLICT,
    message:
      'Este producto tiene historial (vistas de clientas o recomendaciones). Desactívalo en lugar de borrarlo.',
  },
  PRODUCT_VARIANT_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'Variante no encontrada.',
  },
  PRODUCT_VARIANT_ALREADY_EXISTS: {
    status: HttpStatus.CONFLICT,
    message: 'Ya existe una variante con esa marca y presentación.',
  },
  PRODUCT_CATEGORY_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'Categoría de producto no encontrada.',
  },
  PRODUCT_CATEGORY_ALREADY_EXISTS: {
    status: HttpStatus.CONFLICT,
    message: 'Ya existe una categoría de producto con ese nombre.',
  },
  PRODUCT_CATEGORY_IN_USE: {
    status: HttpStatus.CONFLICT,
    message:
      'La categoría tiene productos. Muévelos a otra categoría o desactívala.',
  },
  PRODUCT_TAG_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'Etiqueta no encontrada.',
  },
  PRODUCT_TAG_ALREADY_EXISTS: {
    status: HttpStatus.CONFLICT,
    message: 'Ya existe una etiqueta con ese nombre.',
  },
  PRODUCT_RECOMMENDATION_ALREADY_EXISTS: {
    status: HttpStatus.CONFLICT,
    message: 'Este producto ya está recomendado para ese servicio.',
  },
  PRODUCT_RECOMMENDATION_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'Recomendación no encontrada.',
  },
  PRODUCT_TREATMENT_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'El servicio indicado no existe.',
  },
  PRODUCT_RITUAL_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'Ritual no encontrado.',
  },
  PRODUCT_RITUAL_INVALID_ITEMS: {
    status: HttpStatus.BAD_REQUEST,
    message:
      'Un Ritual debe incluir entre 2 y 10 presentaciones distintas, cada una con cantidad de 1 a 10.',
  },
  PRODUCT_RITUAL_ITEM_UNAVAILABLE: {
    status: HttpStatus.CONFLICT,
    message:
      'Alguna presentación elegida no existe, está inactiva o pertenece a otro Ritual.',
  },
  PRODUCT_RITUAL_CATEGORY: {
    status: HttpStatus.BAD_REQUEST,
    message:
      'Los Rituales van solo en la categoría Combos y los productos normales no pueden ir en ella.',
  },
  PRODUCT_RITUAL_VARIANT_LOCKED: {
    status: HttpStatus.CONFLICT,
    message:
      'Un Ritual tiene un único precio. Edítalo en lugar de agregar o borrar presentaciones.',
  },
  PRODUCT_COMBO_CATEGORY_MISSING: {
    status: HttpStatus.CONFLICT,
    message: 'No existe la categoría Combos. Créala con el nombre "Combos".',
  },
  PRODUCT_IN_RITUAL: {
    status: HttpStatus.CONFLICT,
    message:
      'Este producto está incluido en un Ritual. Quítalo del Ritual o desactívalo en lugar de borrarlo.',
  },
  PRODUCT_IMAGE_UPLOAD_FAILED: {
    status: HttpStatus.BAD_GATEWAY,
    message: 'No pudimos subir la imagen. Intenta de nuevo en unos minutos.',
  },
} as const satisfies Record<string, ErrorDefinition>;

const TESTIMONIALS = {
  TESTIMONIAL_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'Testimonio no encontrado.',
  },
  TESTIMONIAL_IMAGE_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'Este testimonio no tiene esa foto.',
  },
  TESTIMONIAL_IMAGE_UPLOAD_FAILED: {
    status: HttpStatus.BAD_GATEWAY,
    message: 'No pudimos subir la foto. Intenta de nuevo en unos minutos.',
  },
  TESTIMONIAL_REORDER_MISMATCH: {
    status: HttpStatus.CONFLICT,
    message:
      'La lista de testimonios cambió mientras la ordenabas. Recarga e inténtalo de nuevo.',
  },
} as const satisfies Record<string, ErrorDefinition>;

const SHOWCASE = {
  SHOWCASE_CATEGORY_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'Esta categoría no está disponible.',
  },
  SHOWCASE_TREATMENT_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'Este servicio no está disponible.',
  },
  TREATMENT_VIDEO_UPLOAD_FAILED: {
    status: HttpStatus.BAD_GATEWAY,
    message: 'No pudimos subir el video. Intenta de nuevo en unos minutos.',
  },
  TREATMENT_VIDEO_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'Este servicio no tiene video.',
  },
  TREATMENT_IMAGE_UPLOAD_FAILED: {
    status: HttpStatus.BAD_GATEWAY,
    message: 'No pudimos subir la foto. Intenta de nuevo en unos minutos.',
  },
  TREATMENT_IMAGE_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'Este servicio no tiene foto.',
  },
} as const satisfies Record<string, ErrorDefinition>;

const AUTH = {
  AUTH_CURRENT_PASSWORD_INVALID: {
    status: HttpStatus.BAD_REQUEST,
    message: 'La contraseña actual no es correcta.',
  },
  AUTH_PASSWORD_UNCHANGED: {
    status: HttpStatus.BAD_REQUEST,
    message: 'La nueva contraseña debe ser distinta de la actual.',
  },
} as const satisfies Record<string, ErrorDefinition>;

const IDEMPOTENCY = {
  IDEMPOTENCY_KEY_INVALID: {
    status: HttpStatus.BAD_REQUEST,
    message:
      'La clave de idempotencia debe tener entre 8 y 128 caracteres (letras, números, ".", "_", ":" o "-").',
  },
  IDEMPOTENCY_KEY_REUSED: {
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    message:
      'Esta clave de idempotencia ya se usó con otra solicitud. Genera una clave nueva por operación.',
  },
  IDEMPOTENCY_IN_PROGRESS: {
    status: HttpStatus.CONFLICT,
    message:
      'Una solicitud con esta clave de idempotencia todavía se está procesando. Espera y consulta el resultado.',
  },
} as const satisfies Record<string, ErrorDefinition>;

export const ERROR_CATALOG = {
  ...GENERIC,
  ...AUTH,
  ...IDEMPOTENCY,
  ...PLACEMENT,
  ...RESERVATION,
  ...CLIENT,
  ...SCHEDULE,
  ...DEPOSIT,
  ...CONDUIT,
  ...PRODUCT,
  ...SHOWCASE,
  ...TESTIMONIALS,
} as const;

export type ErrorCode = keyof typeof ERROR_CATALOG;

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && value in ERROR_CATALOG;
}
