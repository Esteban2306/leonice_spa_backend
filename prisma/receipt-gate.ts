import { conduitSeedRequest } from './conduit-seed-request';

/**
 * Enciende o apaga la puerta de verificación del comprobante en Conduit:
 * la herramienta que sube el comprobante exige un veredicto aprobado de la
 * imagen (`image-analysis`). Un INVALID nunca pasa; si el análisis falla por
 * un problema técnico, el comprobante se procesa igual (PROCEED_UNVERIFIED)
 * para no perder pagos y queda pendiente de revisión.
 *
 *   pnpm run conduit:receipt-gate on     (simulación)
 *   CONDUIT_GATE_APPLY=true pnpm run conduit:receipt-gate on
 *   CONDUIT_GATE_APPLY=true pnpm run conduit:receipt-gate off   (reversa)
 *
 * `on` se niega si el vínculo no está ACTIVE o si el especialista no tiene un
 * modelo activo: sin eso toda imagen sería rechazada.
 */
const TOOL_NAME = 'registrar_comprobante_automatico';
const CAPABILITY = 'image-analysis';
const REQUIRED_ENV = [
  'CONDUIT_BASE_URL',
  'CONDUIT_API_KEY',
  'CONDUIT_DEFAULT_BOT_ID',
] as const;

type Mode = 'on' | 'off';

interface Binding {
  capability: string;
  mode: string;
  specialistId?: string;
  specialist?: { id?: string };
}
interface Model {
  isActive?: boolean;
  credentialInvalidAt?: string | null;
}
interface Tool {
  id: string;
  name: string;
  verificationCapability?: string | null;
  onTechnicalFailure?: string | null;
}

const asList = <T>(value: T[] | { data: T[] }): T[] =>
  Array.isArray(value) ? value : value.data;

export async function receiptGate(
  mode: Mode,
  env: NodeJS.ProcessEnv = process.env,
  log: (line: string) => void = (line) => console.log(line),
): Promise<void> {
  const missing = REQUIRED_ENV.filter((key) => !env[key]);
  if (missing.length > 0) {
    throw new Error(`Faltan variables: ${missing.join(', ')}`);
  }
  const apply = env.CONDUIT_GATE_APPLY === 'true';
  const botId = env.CONDUIT_DEFAULT_BOT_ID!;
  const request = conduitSeedRequest(
    env.CONDUIT_BASE_URL!,
    env.CONDUIT_API_KEY!,
  );

  const tools = asList(
    await request<Tool[] | { data: Tool[] }>('GET', `bots/${botId}/tools`),
  );
  const tool = tools.find((t) => t.name === TOOL_NAME);
  if (!tool) throw new Error(`${TOOL_NAME} no existe en el bot`);

  if (mode === 'on') {
    const bindings = asList(
      await request<Binding[] | { data: Binding[] }>(
        'GET',
        `bots/${botId}/specialists`,
      ),
    );
    const binding = bindings.find((b) => b.capability === CAPABILITY);
    if (!binding || binding.mode !== 'ACTIVE') {
      throw new Error(
        `El vínculo ${CAPABILITY} está en ${binding?.mode ?? 'ninguno'}: pásalo a ACTIVE antes de encender la puerta (si no, todo comprobante sería rechazado).`,
      );
    }
    const specialistId = binding.specialist?.id ?? binding.specialistId;
    const models = asList(
      await request<Model[] | { data: Model[] }>(
        'GET',
        `specialists/${specialistId}/models`,
      ),
    );
    if (!models.some((m) => m.isActive !== false && !m.credentialInvalidAt)) {
      throw new Error(
        'El especialista de comprobantes no tiene un modelo activo con clave válida.',
      );
    }
  }

  const body =
    mode === 'on'
      ? {
          verificationCapability: CAPABILITY,
          acceptedVerdicts: ['VALID', 'NEEDS_REVIEW'],
          onTechnicalFailure: 'PROCEED_UNVERIFIED',
        }
      : { verificationCapability: null };

  log(
    `[puerta ${mode}] ${TOOL_NAME}: ${tool.verificationCapability ?? 'sin puerta'} → ${
      mode === 'on' ? `${CAPABILITY} (PROCEED_UNVERIFIED)` : 'sin puerta'
    }${apply ? '' : '  · SIMULACIÓN (CONDUIT_GATE_APPLY=true para aplicar)'}`,
  );
  if (!apply) return;
  await request('PATCH', `bots/${botId}/tools/${tool.id}`, body);
  log(`[puerta ${mode}] aplicado`);
}

if (require.main === module) {
  const mode = process.argv[2];
  if (mode !== 'on' && mode !== 'off') {
    console.error('Uso: conduit:receipt-gate on|off');
    process.exit(1);
  }
  receiptGate(mode).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
