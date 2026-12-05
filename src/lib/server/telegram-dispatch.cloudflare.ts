import { env as cfEnv } from "cloudflare:workers";
import type { ServerEnv } from "./env";
import { getTelegramAgent, type TelegramAgent } from "./telegram-agent";
import type {
  TelegramIngestResult,
  TelegramUpdatePayload,
} from "./telegram-agent-contract";

/**
 * Despacho al `TelegramAgent` en Cloudflare Workers.
 *
 * No se rebusca el entorno con `getEnv()`: ese helper normaliza solo strings y
 * perdería el binding del Durable Object. `cloudflare:workers` expone los
 * bindings reales.
 */
function namespace(): DurableObjectNamespace<TelegramAgent> | null {
  const bindings = cfEnv as unknown as {
    TELEGRAM_AGENT?: DurableObjectNamespace<TelegramAgent>;
  };
  return bindings.TELEGRAM_AGENT ?? null;
}

export function hasTelegramAgent(): boolean {
  return namespace() !== null;
}

export async function dispatchTelegramUpdate(
  _env: ServerEnv,
  payload: TelegramUpdatePayload,
): Promise<TelegramIngestResult> {
  const agentNamespace = namespace();
  if (!agentNamespace) {
    throw new Error("Falta el binding TELEGRAM_AGENT en el Worker");
  }

  const agent = await getTelegramAgent(agentNamespace, payload.chatId);
  return agent.ingest(payload);
}
