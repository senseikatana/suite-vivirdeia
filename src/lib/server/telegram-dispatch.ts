import type { ServerEnv } from "./env";
import type {
  TelegramIngestResult,
  TelegramUpdatePayload,
} from "./telegram-agent-contract";

/**
 * Despacho al `TelegramAgent`.
 *
 * Esta es la implementación del runtime Node (`astro dev`, `bun run build`).
 * No hay Durable Objects, así que el webhook cae al procesamiento en línea
 * como antes. En Cloudflare, el alias de Vite sustituye este módulo por
 * `telegram-dispatch.cloudflare.ts` (ver `astro.config.cloudflare.mjs`).
 */
export function hasTelegramAgent(): boolean {
  return false;
}

export async function dispatchTelegramUpdate(
  _env: ServerEnv,
  _payload: TelegramUpdatePayload,
): Promise<TelegramIngestResult> {
  throw new Error(
    "El TelegramAgent solo está disponible en Cloudflare Workers",
  );
}
