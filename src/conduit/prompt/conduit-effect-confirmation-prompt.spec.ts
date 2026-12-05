import { CONDUIT_TOOL_CATALOG } from '../tools/conduit-tool-catalog';
import { CONDUIT_BOT_PROMPT_TEMPLATE } from './conduit-bot-prompt';
import { CONDUIT_INTENT_CATALOG } from '../intents/conduit-intent-catalog';

// Conduit esconde `customerConfirmation` al modelo y se la entrega a la clienta
// él mismo (effectMode ACTIVE). El prompt, el prompt reducido y las
// descripciones de herramientas deben decir lo mismo que el sistema hace.
const NOTE = 'sistemaConfirmaALaClienta';

const line = (text: string, startsWith: string) =>
  text.split('\n').find((l) => l.startsWith(startsWith)) ?? '';

const slimOf = (intent: (typeof CONDUIT_INTENT_CATALOG)[number]) =>
  (intent.config as { slim?: { prompt?: string } } | undefined)?.slim?.prompt ??
  '';

const bookingSlim = CONDUIT_INTENT_CATALOG.map(slimOf).filter((p) =>
  p.includes('crear_reserva_whatsapp'),
);

describe('confirmación de efectos: coherencia del prompt con el sistema', () => {
  const tool = (name: string) =>
    CONDUIT_TOOL_CATALOG.find((t) => t.name === name)!;

  it.each(['crear_reserva_whatsapp', 'reagendar_reserva_whatsapp'])(
    '%s está en ACTIVE y lee la confirmación del negocio',
    (name) => {
      expect(tool(name).effectMode).toBe('ACTIVE');
      expect(tool(name).confirmationPath).toBe('customerConfirmation');
    },
  );

  it('solo esas dos herramientas son de efecto', () => {
    expect(
      CONDUIT_TOOL_CATALOG.filter((t) => t.effectMode).map((t) => t.name),
    ).toEqual(['crear_reserva_whatsapp', 'reagendar_reserva_whatsapp']);
  });

  it('las descripciones ya no mandan comunicar el resumen: lo entrega el sistema', () => {
    expect(tool('crear_reserva_whatsapp').description).not.toMatch(
      /comunica el estado y el resumen/,
    );
    expect(tool('crear_reserva_whatsapp').description).toContain(
      'no la repitas',
    );
    expect(tool('reagendar_reserva_whatsapp').description).toContain(
      'no lo repitas',
    );
  });

  it('el paso 6 no manda repetir la cita si el sistema la confirmó, y conserva anticipo y comprobante', () => {
    const step = line(CONDUIT_BOT_PROMPT_TEMPLATE, '6. ');
    expect(step).toContain(NOTE);
    expect(step).toContain('no la repitas');
    expect(step).toContain('sin él, confírmala tú');
    expect(step).toContain('un solo mensaje ordenado');
    expect(step).toContain('anticipo');
    expect(step).toContain('comprobante');
    expect(step).toContain('No digas que está confirmada');
    expect(step).not.toContain('la cita apartada (servicio, día y hora); que');
  });

  it('con dos reservas el modelo cierra con el anticipo de ambas, no con las citas', () => {
    const rule = line(
      CONDUIT_BOT_PROMPT_TEMPLATE,
      '- "Para mí y para mi hija"',
    );
    expect(rule).toContain('anticipo de ambas en un mensaje (paso 6)');
    expect(rule).not.toContain('con ambas citas y el anticipo');
  });

  it('con dos personas el turno con día y hora termina en un solo resumen y el sí crea sin volver a consultar', () => {
    const rule = line(
      CONDUIT_BOT_PROMPT_TEMPLATE,
      '- "Para mí y para mi hija"',
    );
    expect(rule).toContain('en ese turno consulta disponibilidad de cada una');
    expect(rule).toContain(
      'pregunta una vez persona, servicio, día, hora y precio',
    );
    expect(rule).toContain(
      'Su sí confirma: crear_reserva_whatsapp una vez por persona',
    );
    expect(rule).toContain('sin consultar ni resumir');
  });

  it('reagendar usa el reservationId, propone y ejecuta en el turno del sí, y no repite la confirmación', () => {
    const rule = line(CONDUIT_BOT_PROMPT_TEMPLATE, '- Reagendar:');
    expect(rule).toContain('reservationId');
    expect(rule).toContain('reagendar_reserva_whatsapp en ese turno');
    expect(rule).toContain(NOTE);
    expect(rule).not.toContain('treatmentIds');
  });

  it('el prompt reducido de agendar condiciona el resumen a la nota del sistema y sigue dando el anticipo', () => {
    expect(bookingSlim.length).toBeGreaterThan(0);
    for (const prompt of bookingSlim) {
      const step = prompt.split('\n').find((l) => l.startsWith('6. ')) ?? '';
      expect(step).toContain(`Sin ${NOTE}, cuéntale estado y resumen`);
      expect(step).toContain('anticipo');
      expect(step).toContain('No digas que está confirmada');
      expect(prompt).not.toContain(
        'el resumen tal como vienen, con el anticipo',
      );
      expect(prompt.length).toBeLessThanOrEqual(6000);
    }
  });

  it('el confirmHint cubre mover una cita y mantiene la prohibición de traspasar', () => {
    const hints = CONDUIT_INTENT_CATALOG.map(
      (i) =>
        (i.config as { slim?: { confirmHint?: string } } | undefined)?.slim
          ?.confirmHint,
    ).filter((h): h is string => typeof h === 'string');
    expect(hints.length).toBeGreaterThan(0);
    for (const hint of hints) {
      expect(hint).toContain('reagendar_reserva_whatsapp con su reservationId');
      expect(hint).toContain('crear_reserva_whatsapp');
      expect(hint).toContain('No uses pasar_a_persona');
    }
  });

  it('los términos los guarda el sistema al reservar: el bot no llama registrar_cliente solo por eso', () => {
    expect(CONDUIT_BOT_PROMPT_TEMPLATE).toContain(
      'Los términos los guarda el sistema al reservar.',
    );
    expect(CONDUIT_BOT_PROMPT_TEMPLATE).not.toContain(
      'termsAccepted es false, solo con ese consent',
    );
    const booking = CONDUIT_INTENT_CATALOG.find((i) => i.key === 'booking')!;
    expect(JSON.stringify(booking)).toContain(
      'ya registrada, no lo llames por términos',
    );
  });
});
