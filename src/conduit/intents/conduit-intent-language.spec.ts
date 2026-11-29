import { CONDUIT_INTENT_CATALOG } from './conduit-intent-catalog';
import { CONDUIT_BOT_PROMPT_TEMPLATE } from '../prompt/conduit-bot-prompt';
import { CONDUIT_TOOL_CATALOG } from '../tools/conduit-tool-catalog';

const intent = (key: string) =>
  CONDUIT_INTENT_CATALOG.find((i) => i.key === key)!;

const matches = (key: string, text: string) =>
  intent(key).patterns.some((p) => new RegExp(p).test(text)) &&
  !(intent(key).denyPatterns ?? []).some((p) => new RegExp(p).test(text));

const slim = (key: string) =>
  (intent(key).config as { slim: { prompt: string } }).slim.prompt;

describe('«cancelar» como anular o como pagar', () => {
  it('pedir anular sigue yendo al enlace de cancelación', () => {
    expect(matches('cancel_booking', 'quiero cancelar mi cita')).toBe(true);
    expect(matches('cancel_booking', 'cancela mi cita')).toBe(true);
  });

  it('con señal de pago no se ofrece anular', () => {
    expect(
      matches(
        'cancel_booking',
        'manana te puedo cancelar para apartar la cita',
      ),
    ).toBe(false);
    expect(matches('cancel_booking', 'quiero cancelar el abono')).toBe(false);
    expect(matches('deposit_info', 'quiero cancelar el abono')).toBe(true);
    expect(matches('deposit_info', 'como cancelo el anticipo')).toBe(true);
    expect(matches('deposit_info', 'ya cancele el abono')).toBe(false);
  });

  it('«quiero cancelar» a secas lo decide la IA según si tiene cita', () => {
    expect(matches('cancel_booking', 'quiero cancelar')).toBe(false);
  });

  it('los dos prompts y la herramienta explican que cancelar puede ser pagar', () => {
    for (const prompt of [CONDUIT_BOT_PROMPT_TEMPLATE, slim('booking')]) {
      expect(prompt).toContain('«Cancelar» también es pagar');
      expect(prompt).toContain('si ya pagó');
      expect(prompt).toContain('«ya cancelé»');
      expect(prompt).toContain('No preguntes cuál');
      expect(prompt).toContain('«Quiero cancelar» no es explícito');
    }
    expect(
      CONDUIT_TOOL_CATALOG.find((t) => t.name === 'cancelar_reserva_whatsapp')!
        .description,
    ).toContain('si «cancelar» es pagar');
  });
});

describe('saludos como los escriben las clientas', () => {
  it.each([
    'bnas tardes',
    'bnas noches',
    'bnos dias',
    'hola leo',
    'hola leito buen dia',
    'hola reina buenos dias',
    'buenos dias linda',
  ])('«%s» es un saludo y no un aviso a Leo', (text) => {
    expect(matches('greeting', text)).toBe(true);
    expect(matches('leo_notice', text)).toBe(false);
    expect(matches('leo_request', text)).toBe(false);
  });

  it.each(['leo', 'reina', 'hola leo quiero hablar con ella'])(
    '«%s» no es solo un saludo',
    (text) => {
      expect(matches('greeting', text)).toBe(false);
    },
  );
});
