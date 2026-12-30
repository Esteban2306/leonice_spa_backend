import {
  EXTERNAL_AGENDA_RELEASE,
  RELEASES,
  intentDefinition,
  loadBaseline,
  sameFields,
} from '../../prisma/release-conduit';
import { BUSINESS_INFO_MAPPING_RULES } from '../business-settings/business-info';
import { CONDUIT_INTENT_CATALOG } from './intents/conduit-intent-catalog';
import { CONDUIT_BOT_PROMPT_TEMPLATE } from './prompt/conduit-bot-prompt';

describe('entrega «agenda externa» (uñas, cejas y pestañas)', () => {
  const baseline = loadBaseline(EXTERNAL_AGENDA_RELEASE.id);

  it('toca solo mapeo, prompt e intenciones de IA reducida', () => {
    expect(RELEASES.map((r) => r.id)).toContain(EXTERNAL_AGENDA_RELEASE.id);
    expect(EXTERNAL_AGENDA_RELEASE.mapping).toBe(true);
    expect(EXTERNAL_AGENDA_RELEASE.prompt).toBe(true);
    expect(EXTERNAL_AGENDA_RELEASE.tools).toEqual([]);
    expect(EXTERNAL_AGENDA_RELEASE.intents).toEqual([
      'treatment_question',
      'booking',
    ]);
  });

  it('la foto anterior no tiene las variables nuevas y de verdad difiere', () => {
    expect(baseline.mappingRules).not.toHaveProperty('nails_agenda');
    expect(baseline.mappingRules).not.toHaveProperty('lash_brow_agenda');
    expect(BUSINESS_INFO_MAPPING_RULES.nails_agenda).toBe('negocio.agendaunas');
    expect(BUSINESS_INFO_MAPPING_RULES.lash_brow_agenda).toBe(
      'negocio.agendacejas',
    );
    expect(baseline.prompt).not.toBe(CONDUIT_BOT_PROMPT_TEMPLATE);
    for (const key of EXTERNAL_AGENDA_RELEASE.intents) {
      const next = intentDefinition(
        CONDUIT_INTENT_CATALOG.find((i) => i.key === key)!,
      );
      expect(sameFields(baseline.intents[key], next)).toBe(false);
    }
  });

  it('el prompt y los prompts reducidos nombran las variables que Conduit mostrará', () => {
    expect(CONDUIT_BOT_PROMPT_TEMPLATE).toContain('agendaunas');
    expect(CONDUIT_BOT_PROMPT_TEMPLATE).toContain('agendacejas');
  });

  it('el prompt solo manda a otro número cuando el enlace viene y sin él no deja huecos para inventarlo', () => {
    expect(CONDUIT_BOT_PROMPT_TEMPLATE).toContain(
      'solo con agendaunas (uñas) o agendacejas (cejas, pestañas)',
    );
    expect(CONDUIT_BOT_PROMPT_TEMPLATE).toContain(
      'Sin el enlace no menciones otro número ni enlace',
    );
    expect(CONDUIT_BOT_PROMPT_TEMPLATE).not.toContain(
      'se agendan en otro número: si',
    );
  });

  it('las intenciones reducidas siguen nombrando sus variables', () => {
    for (const key of EXTERNAL_AGENDA_RELEASE.intents) {
      const intent = CONDUIT_INTENT_CATALOG.find((i) => i.key === key)!;
      const slim = (
        intent.config as { slim: { prompt: string; tools: string[] } }
      ).slim;
      expect(slim.prompt).toContain('nailsAgendaLink');
      expect(slim.prompt).toContain('lashBrowAgendaLink');
      expect(slim.tools).toContain('info_negocio');
    }
  });
});
