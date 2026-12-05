import type {
  AICapability,
  AICompletion,
  AIProvider,
  AIRequestOptions,
  ChatMessage,
  JsonRequestOptions,
  ToolEnv,
} from "../types";
import { AIJSONError, type ProviderDriver } from "./driver";
import { createOpenAIDriver } from "./providers/openai";
import { createGroqDriver } from "./providers/groq";
import { createAnthropicDriver } from "./providers/anthropic";
import { createOllamaDriver } from "./providers/ollama";
import { createRadiumDriver } from "./providers/radium";

/**
 * Cliente de IA modular.
 *
 * Selecciona el driver según `AI_PROVIDER` (switch/case) y expone una interfaz
 * única — `AICapability` — con `complete()` y `completeJson<T>()`.
 *
 * Añadir un proveedor = escribir un `ProviderDriver` + un `case` aquí.
 * Ninguna herramienta cambia.
 */
export function createAIClient(env: ToolEnv): AICapability {
  const provider = normalizeProvider(env.AI_PROVIDER);

  let driver: ProviderDriver;
  switch (provider) {
    case "openai":
      driver = createOpenAIDriver(env);
      break;
    case "groq":
      driver = createGroqDriver(env);
      break;
    case "anthropic":
      driver = createAnthropicDriver(env);
      break;
    case "ollama":
      driver = createOllamaDriver(env);
      break;
    case "radium":
      driver = createRadiumDriver(env);
      break;
    default:
      throw new Error(`AI_PROVIDER desconocido: ${String(provider)}`);
  }

  return buildCapability(driver);
}

/**
 * Normaliza el nombre del proveedor para tolerar variantes de la plantilla
 * (p. ej. `radium-ai` → `radium`). Si no se configura, OpenAI es el defecto.
 */
function normalizeProvider(value: string | undefined): AIProvider {
  const normalized = (value ?? "openai").trim().toLowerCase();
  if (normalized === "radium-ai" || normalized === "radiumai") {
    return "radium";
  }
  return normalized as AIProvider;
}

/** Envuelve un driver en la interfaz de alto nivel `AICapability`. */
export function buildCapability(driver: ProviderDriver): AICapability {
  return {
    provider: driver.provider,
    model: driver.defaultModel,

    async complete(
      messages: ChatMessage[],
      options: AIRequestOptions = {},
    ): Promise<AICompletion> {
      const res = await driver.complete(messages, options);
      return {
        text: res.text,
        provider: driver.provider,
        model: res.model,
        usage: res.usage,
      };
    },

    async completeJson<T = unknown>(
      messages: ChatMessage[],
      options: JsonRequestOptions = {},
    ): Promise<T> {
      const maxRetries = options.maxRetries ?? 1;
      const expectedShape = options.expectedShape;

      // Copia mutable: se añaden mensajes de refuerzo/corrección entre intentos.
      const convo: ChatMessage[] = [...messages];

      // Refuerzo inicial si el prompt del usuario no menciona JSON.
      const last = convo[convo.length - 1];
      if (!last || !/json/i.test(last.content)) {
        convo.push({ role: "user", content: jsonHint(expectedShape) });
      }

      let lastRaw = "";

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        const res = await driver.complete(convo, { ...options, json: true });
        lastRaw = res.text;

        const parsed = extractJson(res.text);
        if (parsed !== undefined) return parsed as T;

        // Feedback correctivo para el siguiente intento.
        convo.push({ role: "assistant", content: res.text.slice(0, 4000) });
        convo.push({ role: "user", content: correctionPrompt(expectedShape) });
      }

      throw new AIJSONError(
        "El modelo no devolvió JSON válido tras los reintentos.",
        lastRaw,
      );
    },
  };
}

function jsonHint(expectedShape?: string): string {
  return (
    "Responde con un ÚNICO valor JSON válido y nada más. " +
    "No lo envuelvas en bloques de código, no añadas comentarios y no uses comas finales." +
    (expectedShape ? `\nForma esperada: ${expectedShape}` : "")
  );
}

function correctionPrompt(expectedShape?: string): string {
  return (
    "Tu respuesta anterior no era JSON válido. Vuelve a responder SOLO con un valor JSON válido." +
    (expectedShape ? `\nForma esperada: ${expectedShape}` : "")
  );
}

/**
 * Extracción tolerante del primer valor JSON de una cadena. Cascada:
 *   1) `JSON.parse` directo.
 *   2) Quitar fences de markdown ```json ... ```.
 *   3) Escaneo de llaves/corchetes balanceados (respeta strings escapados).
 */
export function extractJson(text: string): unknown {
  const trimmed = text.trim();

  try {
    return JSON.parse(trimmed);
  } catch {
    /* seguir */
  }

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced?.[1] ?? trimmed).trim();

  try {
    return JSON.parse(candidate);
  } catch {
    /* seguir */
  }

  for (const [open, close] of [
    ["{", "}"],
    ["[", "]"],
  ] as const) {
    const start = candidate.indexOf(open);
    if (start === -1) continue;

    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = start; i < candidate.length; i++) {
      const ch = candidate[i];

      if (inString) {
        if (escaped) escaped = false;
        else if (ch === "\\") escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }

      if (ch === '"') inString = true;
      else if (ch === open) depth++;
      else if (ch === close) {
        depth--;
        if (depth === 0) {
          try {
            return JSON.parse(candidate.slice(start, i + 1));
          } catch {
            return undefined;
          }
        }
      }
    }
  }

  return undefined;
}
