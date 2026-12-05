import type { ToolEnv } from "@workers/lib/types";

/**
 * Entorno del servidor Astro.
 *
 * En local lee `.env` vía `import.meta.env` (Vite). En Cloudflare Workers lee
 * los bindings de `locals.runtime.env`, que tienen prioridad. Así el mismo
 * código funciona en ambos runtimes sin ramas por proveedor.
 */
export interface ServerEnv extends ToolEnv {
  DATABASE_URL: string;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
  APP_ORIGIN: string;
  SECRETS_KEY: string;
}

function runtimeEnv(locals?: App.Locals): Record<string, string | undefined> {
  return locals?.runtime?.env ?? {};
}

export function getEnv(locals?: App.Locals): ServerEnv {
  const runtime = runtimeEnv(locals);
  const vite = import.meta.env;

  return {
    DATABASE_URL: runtime.DATABASE_URL ?? vite.DATABASE_URL ?? "",
    BETTER_AUTH_SECRET:
      runtime.BETTER_AUTH_SECRET ?? vite.BETTER_AUTH_SECRET ?? "",
    BETTER_AUTH_URL: runtime.BETTER_AUTH_URL ?? vite.BETTER_AUTH_URL ?? "",
    APP_ORIGIN: runtime.APP_ORIGIN ?? vite.APP_ORIGIN ?? "",
    SECRETS_KEY: runtime.SECRETS_KEY ?? vite.SECRETS_KEY ?? "",

    AI_PROVIDER: runtime.AI_PROVIDER ?? vite.AI_PROVIDER ?? "ollama",
    OLLAMA_URL:
      runtime.OLLAMA_URL ?? vite.OLLAMA_URL ?? "http://localhost:11434",
    OLLAMA_MODEL:
      runtime.OLLAMA_MODEL ?? vite.OLLAMA_MODEL ?? "qwen2.5-coder:7b",
    OPENAI_API_KEY: runtime.OPENAI_API_KEY ?? vite.OPENAI_API_KEY,
    OPENAI_MODEL: runtime.OPENAI_MODEL ?? vite.OPENAI_MODEL,
    GROQ_API_KEY: runtime.GROQ_API_KEY ?? vite.GROQ_API_KEY,
    GROQ_MODEL: runtime.GROQ_MODEL ?? vite.GROQ_MODEL,
    ANTHROPIC_API_KEY: runtime.ANTHROPIC_API_KEY ?? vite.ANTHROPIC_API_KEY,
    ANTHROPIC_MODEL: runtime.ANTHROPIC_MODEL ?? vite.ANTHROPIC_MODEL,
  };
}
