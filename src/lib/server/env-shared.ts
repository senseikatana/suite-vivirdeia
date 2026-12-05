import type { ToolEnv } from "@workers/lib/types";

/**
 * Entorno del servidor Astro (forma común a todos los runtimes).
 *
 * Cada runtime aporta su propia fuente (`process.env` en Node, el binding
 * `env` de `cloudflare:workers` en Workers); aquí solo se normaliza y se
 * aplican los valores por defecto.
 */
export interface ServerEnv extends ToolEnv {
  DATABASE_URL: string;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
  APP_ORIGIN: string;
  SECRETS_KEY: string;
}

export type EnvRecord = Record<string, string | undefined>;

export function buildServerEnv(
  read: (name: string) => string | undefined,
): ServerEnv {
  return {
    DATABASE_URL: read("DATABASE_URL") ?? "",
    BETTER_AUTH_SECRET: read("BETTER_AUTH_SECRET") ?? "",
    BETTER_AUTH_URL: read("BETTER_AUTH_URL") ?? "",
    APP_ORIGIN: read("APP_ORIGIN") ?? "",
    SECRETS_KEY: read("SECRETS_KEY") ?? "",

    AI_PROVIDER: read("AI_PROVIDER") ?? "ollama",
    OLLAMA_URL: read("OLLAMA_URL") ?? "http://localhost:11434",
    OLLAMA_MODEL: read("OLLAMA_MODEL") ?? "qwen2.5-coder:7b",
    OPENAI_API_KEY: read("OPENAI_API_KEY"),
    OPENAI_MODEL: read("OPENAI_MODEL"),
    OPENAI_BASE_URL: read("OPENAI_BASE_URL"),
    GROQ_API_KEY: read("GROQ_API_KEY"),
    GROQ_MODEL: read("GROQ_MODEL"),
    ANTHROPIC_API_KEY: read("ANTHROPIC_API_KEY"),
    ANTHROPIC_MODEL: read("ANTHROPIC_MODEL"),
  };
}
