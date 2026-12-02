import {
  CANCEL_MEANS_PAY_RELEASE,
  RELEASE,
  intentDefinition,
  loadBaseline,
  sameFields,
  toolDefinition,
} from '../../prisma/release-conduit';
import { CONDUIT_INTENT_CATALOG } from './intents/conduit-intent-catalog';
import { CONDUIT_TOOL_CATALOG } from './tools/conduit-tool-catalog';
import { CONDUIT_BOT_PROMPT_TEMPLATE } from './prompt/conduit-bot-prompt';

describe('entrega «cancelar» como pago y saludos', () => {
  const baseline = loadBaseline(CANCEL_MEANS_PAY_RELEASE.id);

  it('es la entrega por defecto', () => {
    expect(RELEASE.id).toBe(CANCEL_MEANS_PAY_RELEASE.id);
  });

  it('la foto anterior trae solo lo que cambia y de verdad cambió', () => {
    expect(Object.keys(baseline.intents).sort()).toEqual(
      [...CANCEL_MEANS_PAY_RELEASE.intents].sort(),
    );
    expect(Object.keys(baseline.tools)).toEqual(CANCEL_MEANS_PAY_RELEASE.tools);
    for (const key of CANCEL_MEANS_PAY_RELEASE.intents) {
      const next = intentDefinition(
        CONDUIT_INTENT_CATALOG.find((i) => i.key === key)!,
      );
      expect(sameFields(baseline.intents[key], next)).toBe(false);
    }
    for (const name of CANCEL_MEANS_PAY_RELEASE.tools) {
      const next = toolDefinition(
        CONDUIT_TOOL_CATALOG.find((t) => t.name === name)!,
      );
      expect(sameFields(baseline.tools[name], next)).toBe(false);
    }
    expect(baseline.prompt).not.toBe(CONDUIT_BOT_PROMPT_TEMPLATE);
  });
});
