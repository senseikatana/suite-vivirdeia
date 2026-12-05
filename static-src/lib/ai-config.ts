/**
 * Configuración del motor de IA en el navegador.
 *
 * Se guarda en `localStorage` para que el usuario pueda apuntar a su Ollama
 * (o a otro proveedor) sin servidor. En local, Ollama necesita CORS:
 *   OLLAMA_ORIGINS="*" ollama serve
 */
import type { AIProvider, ToolEnv } from "@workers/lib/types";
import { KEYS, readJson, writeJson } from "./storage";

export interface AIConfig {
  provider: AIProvider;
  /** Solo se usa con Ollama. */
  url: string;
  model: string;
  /** Solo para proveedores con API key (se guarda en el navegador). */
  apiKey: string;
}

export const DEFAULT_AI: AIConfig = {
  provider: "ollama",
  url: "http://localhost:11434",
  model: "qwen2.5-coder:7b",
  apiKey: "",
};

export const PROVIDER_MODELS: Record<AIProvider, string> = {
  ollama: "qwen2.5-coder:7b",
  openai: "gpt-4o-mini",
  groq: "llama-3.3-70b-versatile",
  anthropic: "claude-3-5-haiku-latest",
};

export function getAIConfig(): AIConfig {
  const stored = readJson<Partial<AIConfig>>(KEYS.ai, {});
  const provider = (
    ["ollama", "openai", "groq", "anthropic"].includes(String(stored.provider))
      ? stored.provider
      : DEFAULT_AI.provider
  ) as AIProvider;

  return {
    provider,
    url: typeof stored.url === "string" ? stored.url : DEFAULT_AI.url,
    model:
      typeof stored.model === "string" && stored.model
        ? stored.model
        : PROVIDER_MODELS[provider],
    apiKey: typeof stored.apiKey === "string" ? stored.apiKey : "",
  };
}

export function setAIConfig(patch: Partial<AIConfig>): AIConfig {
  const current = getAIConfig();
  const next: AIConfig = {
    ...current,
    ...patch,
    url: (patch.url ?? current.url).trim().replace(/\/$/, ""),
    model: (patch.model ?? current.model).trim(),
    apiKey: (patch.apiKey ?? current.apiKey).trim(),
  };
  writeJson(KEYS.ai, next);
  return next;
}

/** Env que consume `createAIClient` (mismas claves que en el servidor). */
export function aiEnv(): ToolEnv {
  const config = getAIConfig();
  switch (config.provider) {
    case "openai":
      return {
        AI_PROVIDER: "openai",
        OPENAI_API_KEY: config.apiKey,
        OPENAI_MODEL: config.model,
      };
    case "groq":
      return {
        AI_PROVIDER: "groq",
        GROQ_API_KEY: config.apiKey,
        GROQ_MODEL: config.model,
      };
    case "anthropic":
      return {
        AI_PROVIDER: "anthropic",
        ANTHROPIC_API_KEY: config.apiKey,
        ANTHROPIC_MODEL: config.model,
      };
    default:
      return {
        AI_PROVIDER: "ollama",
        OLLAMA_URL: config.url,
        OLLAMA_MODEL: config.model,
      };
  }
}
