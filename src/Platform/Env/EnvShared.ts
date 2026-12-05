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
  APP_ORIGIN_REMOTE?: string;
  SECRETS_KEY: string;
  /** Telegram Bot API (opcional; sin token, la bandeja solo guarda). */
  TELEGRAM_BOT_TOKEN?: string;
  /** Secreto del webhook (`X-Telegram-Bot-Api-Secret-Token`). */
  TELEGRAM_WEBHOOK_SECRET?: string;
  /** Usuario público del bot (sin @) para el botón de la ayuda. */
  TELEGRAM_PUBLIC_USERNAME?: string;
  /** Cuenta que recibe las conversaciones públicas (por defecto, la más antigua). */
  SUPPORT_OWNER_EMAIL?: string;
  /**
   * Allowlist de emails con acceso a `/team` (separados por comas). Si se
   * omite, solo el dueño de los datos (`SUPPORT_OWNER_EMAIL` o la cuenta más
   * antigua) puede usar la bandeja.
   */
  SUPPORT_AGENT_EMAILS?: string;
}

export type EnvRecord = Record<string, string | undefined>;

/** Tolera variantes de la plantilla (`radium-ai` → `radium`). */
function normalizeProvider(value: string | undefined): string {
  const normalized = (value ?? "ollama").trim().toLowerCase();
  if (normalized === "radium-ai" || normalized === "radiumai") {
    return "radium";
  }
  return normalized;
}

/** Base URL de Radium sin secretos y forzando HTTPS en hosts remotos. */
function radiumBaseUrl(env: ServerEnv): string {
  const raw =
    env.RADIUM_BASE_URL?.trim() ||
    env.RADIUM_URL?.trim() ||
    "https://api.radium.cloud/v1";
  try {
    const url = new URL(raw);
    const localHosts = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
    if (url.protocol === "http:" && !localHosts.has(url.hostname)) {
      url.protocol = "https:";
      return url.toString().replace(/\/+$/, "");
    }
  } catch {
    // URL inválida: se muestra tal cual.
  }
  return raw.replace(/\/+$/, "");
}

/** Resumen legible del proveedor de IA activo (para salud y ajustes). */
export function describeAI(env: ServerEnv): {
  provider: string;
  model: string;
  url: string;
} {
  switch (normalizeProvider(env.AI_PROVIDER)) {
    case "radium":
      return {
        provider: "radium",
        model: env.RADIUM_MODEL ?? "hal-2.0",
        url: radiumBaseUrl(env),
      };
    case "openai":
      return {
        provider: "openai",
        model: env.OPENAI_MODEL ?? "gpt-4o-mini",
        url: env.OPENAI_BASE_URL ?? "https://api.openai.com/v1",
      };
    case "groq":
      return {
        provider: "groq",
        model: env.GROQ_MODEL ?? "llama-3.3-70b-versatile",
        url: "https://api.groq.com/openai/v1",
      };
    case "anthropic":
      return {
        provider: "anthropic",
        model: env.ANTHROPIC_MODEL ?? "claude-3-5-haiku-latest",
        url: "https://api.anthropic.com/v1",
      };
    default:
      return {
        provider: "ollama",
        model: env.OLLAMA_MODEL ?? "qwen2.5-coder:7b",
        url: env.OLLAMA_URL ?? "http://localhost:11434",
      };
  }
}

export function buildServerEnv(
  read: (name: string) => string | undefined,
): ServerEnv {
  return {
    DATABASE_URL: read("DATABASE_URL") ?? "",
    BETTER_AUTH_SECRET: read("BETTER_AUTH_SECRET") ?? "",
    BETTER_AUTH_URL: read("BETTER_AUTH_URL") ?? "",
    APP_ORIGIN: read("APP_ORIGIN") ?? "",
    APP_ORIGIN_REMOTE: read("APP_ORIGIN_REMOTE"),
    SECRETS_KEY: read("SECRETS_KEY") ?? "",

    AI_PROVIDER: read("AI_PROVIDER") ?? "ollama",
    OLLAMA_URL: read("OLLAMA_URL") ?? "http://localhost:11434",
    OLLAMA_MODEL: read("OLLAMA_MODEL") ?? "qwen2.5-coder:7b",
    OPENAI_API_KEY: read("OPENAI_API_KEY"),
    OPENAI_MODEL: read("OPENAI_MODEL"),
    OPENAI_BASE_URL: read("OPENAI_BASE_URL"),
    RADIUM_API_KEY: read("RADIUM_API_KEY"),
    RADIUM_MODEL: read("RADIUM_MODEL"),
    RADIUM_BASE_URL: read("RADIUM_BASE_URL"),
    RADIUM_URL: read("RADIUM_URL"),
    GROQ_API_KEY: read("GROQ_API_KEY"),
    GROQ_MODEL: read("GROQ_MODEL"),
    ANTHROPIC_API_KEY: read("ANTHROPIC_API_KEY"),
    ANTHROPIC_MODEL: read("ANTHROPIC_MODEL"),

    TELEGRAM_BOT_TOKEN: read("TELEGRAM_BOT_TOKEN"),
    TELEGRAM_WEBHOOK_SECRET: read("TELEGRAM_WEBHOOK_SECRET"),
    TELEGRAM_PUBLIC_USERNAME: read("TELEGRAM_PUBLIC_USERNAME"),
    SUPPORT_OWNER_EMAIL: read("SUPPORT_OWNER_EMAIL"),
    SUPPORT_AGENT_EMAILS: read("SUPPORT_AGENT_EMAILS"),
  };
}
