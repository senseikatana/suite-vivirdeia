/// <reference types="astro/client" />
/// <reference types="@cloudflare/workers-types" />

/**
 * Bindings del Worker en Cloudflare (Astro v6+).
 *
 * `cloudflare:workers` lo declara `@cloudflare/workers-types`; aquí solo
 * ampliamos `Cloudflare.Env` con los bindings que no son strings.
 */
declare namespace Cloudflare {
  interface Env {
    /** Namespace del Durable Object que atiende Telegram (una instancia/chat). */
    TELEGRAM_AGENT?: DurableObjectNamespace<
      import("./Features/Support/Adapters/Telegram/Agent").TelegramAgent
    >;
  }
}

/** Variables de entorno cargadas desde `.env` (solo servidor salvo PUBLIC_). */
interface ImportMetaEnv {
  /** URL pública del backend. En local es el propio origen SSR. */
  readonly PUBLIC_API_URL: string;

  // Neon (gratis)
  readonly DATABASE_URL: string;

  // Better Auth
  readonly BETTER_AUTH_URL: string;
  readonly BETTER_AUTH_SECRET: string;
  readonly APP_ORIGIN: string;
  /** Origen público de producción (dominio propio). */
  readonly APP_ORIGIN_REMOTE?: string;

  // Cifrado de secretos (webhooks)
  readonly SECRETS_KEY: string;

  // IA (Ollama local por defecto)
  readonly AI_PROVIDER:
    | "openai"
    | "groq"
    | "anthropic"
    | "ollama"
    | "radium"
    | "radium-ai"
    | undefined;
  readonly OLLAMA_URL?: string;
  readonly OLLAMA_MODEL?: string;
  readonly OPENAI_API_KEY?: string;
  readonly OPENAI_MODEL?: string;
  /** Base URL compatible con OpenAI (p. ej. https://tokenharbor.ai/v1). */
  readonly OPENAI_BASE_URL?: string;
  /** Radium (gateway compatible con OpenAI). */
  readonly RADIUM_API_KEY?: string;
  readonly RADIUM_MODEL?: string;
  readonly RADIUM_BASE_URL?: string;
  /** Alias aceptado en `.env` (la plantilla usa `RADIUM_URL`). */
  readonly RADIUM_URL?: string;
  readonly GROQ_API_KEY?: string;
  readonly GROQ_MODEL?: string;
  readonly ANTHROPIC_API_KEY?: string;
  readonly ANTHROPIC_MODEL?: string;

  // Telegram Bot API (opcional; sin configurar, la bandeja solo guarda)
  readonly TELEGRAM_BOT_TOKEN?: string;
  readonly TELEGRAM_WEBHOOK_SECRET?: string;
  readonly TELEGRAM_PUBLIC_USERNAME?: string;
  readonly SUPPORT_OWNER_EMAIL?: string;
  /** Emails con acceso a `/team`, separados por comas (vacío = solo el dueño). */
  readonly SUPPORT_AGENT_EMAILS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare namespace App {
  interface Locals {
    user?: {
      id: string;
      email: string;
      name: string;
    };
    session?: {
      id: string;
      userId: string;
    };
    /** Bindings de runtime cuando se despliega en Cloudflare (opcional). */
    runtime?: {
      env?: Record<string, string | undefined>;
    };
    /** Idioma resuelto del pathname (por defecto, español). */
    locale: import("./i18n").Locale;
  }
}
