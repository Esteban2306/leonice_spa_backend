import {
  EFFECT_CONFIRMATION_RELEASE,
  RELEASES,
  intentDefinition,
  loadBaseline,
  sameFields,
  toolDefinition,
} from '../../prisma/release-conduit';
import { CONDUIT_INTENT_CATALOG } from './intents/conduit-intent-catalog';
import { CONDUIT_TOOL_CATALOG } from './tools/conduit-tool-catalog';
import { CONDUIT_BOT_PROMPT_TEMPLATE } from './prompt/conduit-bot-prompt';

describe('entrega «confirmación de efectos»', () => {
  const baseline = loadBaseline(EFFECT_CONFIRMATION_RELEASE.id);

  it('está registrada entre las entregas disponibles', () => {
    expect(RELEASES.map((r) => r.id)).toContain(EFFECT_CONFIRMATION_RELEASE.id);
  });

  it('la foto anterior trae solo lo que cambia y de verdad cambió', () => {
    expect(Object.keys(baseline.intents).sort()).toEqual(
      [...EFFECT_CONFIRMATION_RELEASE.intents].sort(),
    );
    expect(Object.keys(baseline.tools).sort()).toEqual(
      [...EFFECT_CONFIRMATION_RELEASE.tools].sort(),
    );
    for (const key of EFFECT_CONFIRMATION_RELEASE.intents) {
      const next = intentDefinition(
        CONDUIT_INTENT_CATALOG.find((i) => i.key === key)!,
      );
      expect(sameFields(baseline.intents[key], next)).toBe(false);
    }
    for (const name of EFFECT_CONFIRMATION_RELEASE.tools) {
      const next = toolDefinition(
        CONDUIT_TOOL_CATALOG.find((t) => t.name === name)!,
      );
      expect(sameFields(baseline.tools[name], next)).toBe(false);
    }
    expect(baseline.prompt).not.toBe(CONDUIT_BOT_PROMPT_TEMPLATE);
  });

  it('las herramientas anteriores se publicaron sin efectos (OFF)', () => {
    for (const name of EFFECT_CONFIRMATION_RELEASE.tools) {
      expect(baseline.tools[name].effectMode).toBe('OFF');
      expect(baseline.tools[name].confirmationPath).toBeNull();
    }
  });
});
