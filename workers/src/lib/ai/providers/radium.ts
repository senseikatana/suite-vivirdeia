import type { ToolEnv } from "../../types";
import type { ProviderDriver } from "../driver";
import { createOpenAICompatibleDriver } from "./openai-compat";

/**
 * Driver para Radium (`https://api.radium.cloud/v1`).
 * Habla el wire format OpenAI `/chat/completions`, así que reutiliza el driver
 * compatible. Modelos habituales: hal-2.0, hal-2.0-preview, clarke-1.0,
 * tycho-1.0.
 *
 * La base URL se toma de `RADIUM_BASE_URL` o, por compatibilidad con la
 * plantilla, de `RADIUM_URL`.
 */
export function createRadiumDriver(env: ToolEnv): ProviderDriver {
  if (!env.RADIUM_API_KEY) {
    throw new Error("RADIUM_API_KEY es obligatorio cuando AI_PROVIDER=radium");
  }

  return createOpenAICompatibleDriver("radium", {
    baseURL: resolveRadiumBaseUrl(env),
    apiKey: env.RADIUM_API_KEY,
    defaultModel: env.RADIUM_MODEL ?? "hal-2.0",
  });
}

/**
 * Resuelve la base URL de Radium y evita enviar la API key en claro:
 * si la URL configurada usa `http://` en un host remoto, se fuerza `https://`.
 * Las direcciones locales (`localhost`, `127.0.0.1`, `::1`) se respetan para
 * gateways de desarrollo.
 */
export function resolveRadiumBaseUrl(env: ToolEnv): string {
  const raw =
    env.RADIUM_BASE_URL?.trim() ||
    env.RADIUM_URL?.trim() ||
    "https://api.radium.cloud/v1";

  const base = raw.replace(/\/+$/, "");

  try {
    const url = new URL(base);
    const localHosts = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
    if (url.protocol === "http:" && !localHosts.has(url.hostname)) {
      url.protocol = "https:";
      return url.toString().replace(/\/+$/, "");
    }
  } catch {
    // URL no válida: se devuelve tal cual y el fetch fallará con un error claro.
  }

  return base;
}
