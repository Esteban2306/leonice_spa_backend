type JsonSchema = Record<string, unknown>;

export interface ConduitToolDefinition {
  name: string;
  description: string;
  httpMethod: 'GET' | 'POST' | 'PATCH';
  path: string;
  parametersSchema: JsonSchema;
  injectPhoneParamName?: string;
  pausesBotMinutes?: number;
  pinResultInMemory?: boolean;
  /** Herramienta de efecto: Conduit entrega tal cual el texto de `confirmationPath` de la respuesta. */
  effectMode?: 'OFF' | 'SHADOW' | 'ACTIVE';
  confirmationPath?: string;
  requiresImageAttachment?: boolean;
  imageParamName?: string;
}

const PHONE = {
  type: 'string',
  description: 'Teléfono del chat. Lo completa Conduit; no lo pidas.',
};
const UUID = (description: string) => ({
  type: 'string',
  format: 'uuid',
  description,
});
const DATE = (description: string) => ({
  type: 'string',
  format: 'date',
  description: `${description} (YYYY-MM-DD, hora de Bogotá)`,
});
const CONSENTS = {
  type: 'array',
  description:
    'Consentimientos que la clienta aceptó o rechazó de forma explícita en el chat.',
  items: {
    type: 'object',
    required: ['type', 'accepted', 'policyVersion'],
    properties: {
      type: {
        enum: [
          'DATOS_SALUD',
          'MARKETING',
          'TERMINOS_SERVICIO',
          'AUTORIZACION_MENOR',
        ],
      },
      accepted: { type: 'boolean' },
      policyVersion: { type: 'string' },
    },
  },
};

export const CONDUIT_TOOL_CATALOG: readonly ConduitToolDefinition[] = [
  {
    name: 'consultar_cliente',
    description:
      'Busca a la clienta del chat por su teléfono en el CRM. Devuelve registered, su nombre (name y firstName), las personas por las que ya agendó (dependents: nombre y fecha de nacimiento), si aceptó los términos (termsAccepted) y su perfil capilar (hairProfile.status VALID, EXPIRED o MISSING) su última visita (lastVisit: fecha y servicio) y noDepositNeeded si es clienta de confianza (no se le pide anticipo). Llámala al inicio de la conversación y antes de pedir datos o dar precios.',
    httpMethod: 'GET',
    path: '/conduit/clients/me',
    pinResultInMemory: true,
    parametersSchema: { type: 'object', properties: {} },
  },
  {
    name: 'info_negocio',
    description:
      'Datos reales del spa: anticipo (monto e instrucciones de pago), políticas, dirección y horario semanal. Úsala antes de responder sobre pagos, políticas, ubicación u horario; nunca inventes estos datos.',
    httpMethod: 'GET',
    path: '/conduit/business-info',
    parametersSchema: { type: 'object', properties: {} },
  },
  {
    name: 'info_productos',
    description:
      'Productos de la tienda: precio por marca y presentación, para qué sirve, beneficios, modo de uso, precauciones y los tratamientos con los que se recomienda. Úsala cuando pregunten por un producto, su precio, si lo tienen o qué recomiendas para un tratamiento o necesidad; query es lo que pidió la clienta, o vacío para ver el catálogo. El sistema no lleva inventario: disponible significa que está en el catálogo, no que haya unidades. Incluye los Rituales (combos con precio especial, type ritual) con lo que traen y el ahorro, y la promoción vigente (promotion, promoPrice por presentación); si un resultado trae hint, síguelo.',
    httpMethod: 'GET',
    path: '/conduit/products',
    parametersSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          maxLength: 80,
          description:
            'Producto o necesidad tal como la dijo la clienta, por ejemplo "shampoo para cabello seco"',
        },
      },
    },
  },
  {
    name: 'promociones_vigentes',
    description:
      'Promociones vigentes de servicios, productos y kits, con descuento, precio normal, precio con promoción y hasta cuándo. Úsala cuando pregunte qué promociones o descuentos hay; dilas tal como vienen y nunca inventes otras.',
    httpMethod: 'GET',
    path: '/conduit/promotions',
    parametersSchema: { type: 'object', properties: {} },
  },
  {
    name: 'solicitar_compra_producto',
    description:
      'Registra el pedido de productos de la clienta y avisa al equipo. Llámala en cuanto diga que lo quiere (no por una consulta de precio), aunque aún no sepas cómo lo recibe o paga: si falta algo, NO lo registra y devuelve el resumen con las opciones para preguntarle (faltan, opcionesEntrega, opcionesPago); cuando responda, llámala de nuevo con entrega, pago y direccion. Pasa cada producto con el nombre exacto de info_productos (sin descripción ni precio), su presentación y la cantidad. Sigue siempre su hint.',
    httpMethod: 'POST',
    path: '/conduit/products/purchase-request',
    injectPhoneParamName: 'phone',
    pinResultInMemory: true,
    parametersSchema: {
      type: 'object',
      required: ['items'],
      properties: {
        phone: PHONE,
        items: {
          type: 'array',
          minItems: 1,
          maxItems: 10,
          items: {
            type: 'object',
            required: ['producto', 'cantidad'],
            properties: {
              producto: {
                type: 'string',
                minLength: 2,
                maxLength: 120,
                description:
                  'Nombre exacto del producto o kit como lo dio info_productos, sin descripción, cantidad ni precio',
              },
              presentacion: {
                type: 'string',
                maxLength: 60,
                description: 'Presentación elegida, por ejemplo "300 ml"',
              },
              cantidad: { type: 'integer', minimum: 1, maximum: 20 },
            },
          },
        },
        request: {
          type: 'string',
          minLength: 3,
          maxLength: 400,
          description: 'Lo que pidió en sus palabras, si ayuda al equipo',
        },
        notes: {
          type: 'string',
          maxLength: 600,
          description: 'Algo más que el equipo deba saber',
        },
        entrega: {
          type: 'string',
          enum: ['DOMICILIO', 'RECOGER'],
          description:
            'DOMICILIO si se lo enviamos a su casa, RECOGER si lo recoge en el spa',
        },
        pago: {
          type: 'string',
          enum: ['TRANSFERENCIA', 'CONTRAENTREGA', 'EN_TIENDA'],
          description:
            'TRANSFERENCIA (envía comprobante), CONTRAENTREGA (efectivo al recibirlo, solo a domicilio) o EN_TIENDA (paga al recogerlo)',
        },
        direccion: {
          type: 'string',
          minLength: 5,
          maxLength: 300,
          description: 'Dirección completa con barrio, solo si es a domicilio',
        },
      },
    },
  },
  {
    name: 'registrar_pago_pedido',
    description:
      'Registra la foto del comprobante de pago de su pedido de productos para que el equipo lo verifique. No confirma el pago.',
    httpMethod: 'POST',
    path: '/conduit/product-orders/payment',
    injectPhoneParamName: 'phone',
    requiresImageAttachment: true,
    imageParamName: 'imageBase64',
    parametersSchema: {
      type: 'object',
      required: ['phone'],
      properties: {
        phone: PHONE,
        pedido: {
          type: 'string',
          maxLength: 12,
          description: 'Código del pedido (P-0042) si lo sabes',
        },
        montoComprobante: {
          type: 'number',
          minimum: 0,
          description:
            'El monto que leyó el sistema en el comprobante (amount), si lo hay',
        },
      },
    },
  },
  {
    name: 'listar_tratamientos',
    description:
      'Servicios activos con id, precio en pesos, duración y promoción vigente (promotion). Si la clienta tiene perfil capilar vigente el precio es el suyo (personalizedPrice); si no, es un rango (priceIsRange) y el precio final se confirma tras el diagnóstico en el spa. Úsala antes de ofrecer un servicio, cuando pregunten precios o promociones, o si hay ambigüedad.',
    httpMethod: 'GET',
    path: '/conduit/booking/treatments',
    parametersSchema: { type: 'object', properties: {} },
  },
  {
    name: 'recomendar_para',
    description:
      'Qué recomienda el spa para lo que le pasa a la clienta en su cabello o cuero cabelludo (caída, frizz, resequedad, grasa, caspa, puntas, daño, color, volumen): devuelve los servicios y los productos o kits del catálogo que coinciden, con su porqué (why) y precio. Úsala siempre que cuente un problema o pida una recomendación.',
    httpMethod: 'GET',
    path: '/conduit/recommendations',
    parametersSchema: {
      type: 'object',
      required: ['need'],
      properties: {
        need: {
          type: 'string',
          maxLength: 200,
          description: 'Lo que contó la clienta, con sus palabras',
        },
      },
    },
  },
  {
    name: 'guardar_precio_del_equipo',
    description:
      'Guarda el precio que una persona del equipo ([Persona del equipo] en el historial) le dio a esta clienta para un servicio de precio variable. Se verifica contra el mensaje real del equipo y, al agendar ese servicio, se cobra ese precio. Nunca la uses con un precio que dijiste tú o que diga la clienta.',
    httpMethod: 'POST',
    path: '/conduit/team-quotes',
    injectPhoneParamName: 'phone',
    parametersSchema: {
      type: 'object',
      required: ['treatmentName', 'price'],
      properties: {
        phone: PHONE,
        treatmentName: {
          type: 'string',
          minLength: 2,
          maxLength: 80,
          description: 'El servicio al que se refiere el precio',
        },
        price: {
          type: 'integer',
          minimum: 10000,
          maximum: 10000000,
          description:
            'El precio que escribió el equipo, en pesos y solo dígitos (350000)',
        },
      },
    },
  },
  {
    name: 'info_tratamiento',
    description:
      'Ficha de UN tratamiento por su nombre: qué es, para quién, beneficios, precio (con la aclaración de rango o precio propio), duración y si requiere valoración. Si el nombre es ambiguo devuelve las opciones.',
    httpMethod: 'GET',
    path: '/conduit/booking/treatments/detail',
    parametersSchema: {
      type: 'object',
      required: ['query'],
      properties: {
        query: {
          type: 'string',
          minLength: 2,
          maxLength: 80,
          description: 'Nombre del tratamiento tal como lo dijo la clienta',
        },
      },
    },
  },
  {
    name: 'consultar_disponibilidad',
    description:
      'Horarios libres de un servicio en un día, uno por hora. Ofrece solo los que devuelva. Si la clienta pide una hora exacta (por ejemplo 8:30), puedes intentar agendarla: la reserva confirma si cabe.',
    httpMethod: 'GET',
    path: '/conduit/booking/availability',
    parametersSchema: {
      type: 'object',
      required: ['treatmentId', 'date'],
      properties: {
        treatmentId: UUID('Servicio devuelto por listar_tratamientos'),
        date: DATE('Día a consultar'),
      },
    },
  },
  {
    name: 'disponibilidad_combo',
    description:
      'Horarios libres, uno por hora, para uno o varios servicios (en un combo todos empiezan a la misma hora) en un rango de días. Pasa siempre treatmentIds (ids de listar_tratamientos; al reagendar, el treatmentId de la cita en reservas_proximas). Al reagendar usa además purpose=RESCHEDULE y el reservationId de esa cita.',
    httpMethod: 'GET',
    path: '/conduit/booking/availability/calendar',
    parametersSchema: {
      type: 'object',
      required: ['treatmentIds', 'from', 'to'],
      properties: {
        treatmentIds: {
          type: 'string',
          description:
            'Obligatorio: IDs de servicios (treatmentId de listar_tratamientos o de reservas_proximas) separados por coma, máximo 5. Nunca el reservationId de una cita',
        },
        reservationId: UUID(
          'Solo al reagendar: cita devuelta por reservas_proximas; el sistema toma el servicio de esa cita',
        ),
        from: DATE('Primer día'),
        to: DATE('Último día'),
        purpose: { enum: ['CREATE', 'RESCHEDULE'] },
      },
    },
  },
  {
    name: 'registrar_cliente',
    description:
      'Registra a una clienta nueva (nombre completo; la fecha de nacimiento es opcional) o actualiza sus consentimientos. Úsala al inicio si no sabes si ya es clienta. Si una interesada sin cita quiere dejar sus datos para escribir después, basta su nombre completo.',
    httpMethod: 'POST',
    path: '/conduit/clients',
    injectPhoneParamName: 'phone',
    parametersSchema: {
      type: 'object',
      required: ['phone'],
      properties: {
        phone: PHONE,
        name: { type: 'string', description: 'Nombre completo' },
        birthDate: DATE('Fecha de nacimiento (opcional)'),
        isPregnant: {
          type: 'boolean',
          description: 'Solo con consentimiento DATOS_SALUD',
        },
        allergies: {
          type: 'string',
          description: 'Solo con consentimiento DATOS_SALUD',
        },
        consents: CONSENTS,
      },
    },
  },
  {
    name: 'actualizar_perfil_cliente',
    description:
      'Actualiza embarazo, alergias o consentimientos de una clienta registrada. Pide antes consentimiento explícito para datos de salud.',
    httpMethod: 'PATCH',
    path: '/conduit/clients',
    injectPhoneParamName: 'phone',
    parametersSchema: {
      type: 'object',
      required: ['phone'],
      properties: {
        phone: PHONE,
        isPregnant: { type: 'boolean' },
        allergies: { type: 'string' },
        consents: CONSENTS,
      },
    },
  },
  {
    name: 'crear_reserva_whatsapp',
    description:
      'Crea la reserva cuando la clienta confirmó servicio(s), fecha y hora exactos. Llámala una sola vez. El sistema le entrega a la clienta la confirmación (servicio, día, hora y estado): no la repitas. El precio ya incluye la promoción vigente.',
    httpMethod: 'POST',
    path: '/conduit/booking/reservations',
    injectPhoneParamName: 'client.phone',
    effectMode: 'ACTIVE',
    confirmationPath: 'customerConfirmation',
    parametersSchema: {
      type: 'object',
      required: ['client', 'scheduledStart'],
      properties: {
        client: {
          type: 'object',
          required: ['phone'],
          properties: {
            phone: PHONE,
            name: {
              type: 'string',
              description: 'Obligatorio si es clienta nueva',
            },
            birthDate: DATE('Opcional: envíala solo si ella la dio'),
            isPregnant: { type: 'boolean' },
            allergies: { type: 'string' },
            consent: {
              type: 'object',
              required: ['healthDataConsent', 'policyVersion'],
              properties: {
                healthDataConsent: { type: 'boolean' },
                policyVersion: { type: 'string' },
              },
            },
          },
        },
        dependent: {
          type: 'object',
          required: ['name', 'birthDate'],
          description:
            'Solo cuando la cita es para otra persona (hija, mamá, amiga, pareja...). Su nombre completo y su fecha de nacimiento, no los de quien escribe. Sin este campo la cita es de quien escribe. Una llamada por persona.',
          properties: {
            name: { type: 'string', minLength: 3, maxLength: 100 },
            birthDate: DATE('Fecha de nacimiento de esa persona'),
          },
        },
        treatments: {
          type: 'array',
          minItems: 1,
          items: { type: 'string', format: 'uuid' },
          description:
            'IDs de los servicios confirmados (si los tienes). El campo se llama treatments, no treatmentIds',
        },
        treatmentNames: {
          type: 'array',
          minItems: 1,
          items: { type: 'string', minLength: 2, maxLength: 80 },
          description:
            'Nombres de los servicios confirmados, como se los dijiste a la clienta. Úsalo si no tienes el id: no hace falta consultar la lista de nuevo',
        },
        scheduledStart: {
          type: 'string',
          description:
            'Inicio con zona horaria de Bogotá, p. ej. 2026-10-17T15:00:00-05:00',
        },
      },
    },
  },
  {
    name: 'reservas_proximas',
    description:
      'Citas futuras de la clienta del chat, agrupadas por día; cada cita trae reservationId (para cancelar o reagendar), treatmentId (el servicio) y la hora ya en hora local: usa fecha y hora tal cual, sin convertir nada. Si una cita es para otra persona trae para con su nombre. Úsala antes de consultar, cancelar o reagendar.',
    httpMethod: 'GET',
    path: '/conduit/booking/reservations/upcoming',
    injectPhoneParamName: 'phone',
    parametersSchema: {
      type: 'object',
      required: ['phone'],
      properties: { phone: PHONE },
    },
  },
  {
    name: 'reagendar_reserva_whatsapp',
    description:
      'Mueve una cita a un horario devuelto por disponibilidad_combo con purpose=RESCHEDULE, tras confirmación explícita. El sistema le confirma el cambio a la clienta: no lo repitas.',
    httpMethod: 'POST',
    path: '/conduit/booking/reservations/reschedule',
    injectPhoneParamName: 'phone',
    effectMode: 'ACTIVE',
    confirmationPath: 'customerConfirmation',
    parametersSchema: {
      type: 'object',
      required: ['phone', 'reservationId', 'newScheduledStart'],
      properties: {
        phone: PHONE,
        reservationId: UUID('Cita devuelta por reservas_proximas'),
        newScheduledStart: {
          type: 'string',
          description:
            'Nuevo inicio con zona horaria, p. ej. 2026-10-17T15:00:00-05:00',
        },
      },
    },
  },
  {
    name: 'enlace_cancelacion',
    description:
      'Enlace seguro para que la clienta gestione o cancele su próxima cita sin escribir al spa. Úsala cuando quiera cancelar y prefiera el enlace.',
    httpMethod: 'GET',
    path: '/conduit/booking/reservations/cancellation-link',
    injectPhoneParamName: 'phone',
    parametersSchema: {
      type: 'object',
      required: ['phone'],
      properties: { phone: PHONE },
    },
  },
  {
    name: 'cancelar_reserva_whatsapp',
    description:
      'Cancela una cita (SINGLE) o todas las del día (DAY) tras confirmación explícita. Ofrece reagendar antes. No la uses si «cancelar» es pagar. Los anticipos no se devuelven.',
    httpMethod: 'POST',
    path: '/conduit/booking/reservations/cancel',
    injectPhoneParamName: 'phone',
    parametersSchema: {
      type: 'object',
      required: ['phone', 'reservationId', 'scope'],
      properties: {
        phone: PHONE,
        reservationId: UUID('Cita devuelta por reservas_proximas'),
        scope: { enum: ['SINGLE', 'DAY'] },
        reason: { type: 'string', maxLength: 300 },
      },
    },
  },
  {
    name: 'depositos_pendientes',
    description:
      'Reservas de la clienta que esperan anticipo y su pedido de productos abierto (openProductOrder). Úsala cuando envíe un comprobante o pregunte por un anticipo o un pago.',
    httpMethod: 'GET',
    path: '/deposits/pending',
    injectPhoneParamName: 'phone',
    parametersSchema: {
      type: 'object',
      required: ['phone'],
      properties: { phone: PHONE },
    },
  },
  {
    name: 'registrar_comprobante_automatico',
    description:
      'Sube la foto del comprobante que la clienta envió para que el equipo la revise. No confirma el pago ni registra montos. Sin reservationId usa la única reserva pendiente.',
    httpMethod: 'POST',
    path: '/deposits/automatic',
    injectPhoneParamName: 'phone',
    requiresImageAttachment: true,
    imageParamName: 'imageBase64',
    parametersSchema: {
      type: 'object',
      required: ['phone'],
      properties: {
        phone: PHONE,
        reservationId: UUID('Opcional si solo hay una reserva pendiente'),
      },
    },
  },
  {
    name: 'avisar_a_leo',
    description:
      'Avisa SOLO a Leo, la dueña, que esta clienta necesita hablar con ella (un tema que no es una cita o insiste en hablar con Leo). Su número nunca se da. Pausa el asistente en este chat salvo para preguntas de citas.',
    httpMethod: 'POST',
    path: '/conduit/handoff/owner',
    injectPhoneParamName: 'phone',
    pausesBotMinutes: 240,
    parametersSchema: {
      type: 'object',
      required: ['reason'],
      properties: {
        phone: PHONE,
        reason: { type: 'string', minLength: 3, maxLength: 300 },
        summary: { type: 'string', maxLength: 1000 },
      },
    },
  },
  {
    name: 'consultar_al_equipo',
    description:
      'Le pide a una profesional del spa que le recomiende a la clienta el servicio o producto que le conviene, cuando no sabe cuál y elige esa opción, contó qué le pasa a su cabello o envió una foto para eso. Avisa al equipo SIN pausar el asistente: la profesional responde en el chat y el asistente sigue con lo que recomiende.',
    httpMethod: 'POST',
    path: '/conduit/handoff/advice',
    injectPhoneParamName: 'phone',
    parametersSchema: {
      type: 'object',
      required: ['reason'],
      properties: {
        phone: PHONE,
        reason: {
          type: 'string',
          minLength: 3,
          maxLength: 250,
          description:
            'Qué quiere saber (servicio o producto) y qué le pasa a su cabello, en una frase.',
        },
        summary: { type: 'string', maxLength: 1000 },
      },
    },
  },
  {
    name: 'pasar_a_persona',
    description:
      'Pasa la conversación a una persona del spa: si la clienta lo pide, hay una queja, un tema de salud, un tema interno que no es una cita (pagos que no son un anticipo pendiente, fotos o videos de su visita, facturas) o dos intentos fallidos. Avisa al equipo y pausa el asistente en este chat salvo para preguntas de citas.',
    httpMethod: 'POST',
    path: '/conduit/handoff',
    injectPhoneParamName: 'phone',
    pausesBotMinutes: 240,
    parametersSchema: {
      type: 'object',
      required: ['reason'],
      properties: {
        phone: PHONE,
        reason: { type: 'string', minLength: 3, maxLength: 300 },
        summary: { type: 'string', maxLength: 1000 },
      },
    },
  },
];
