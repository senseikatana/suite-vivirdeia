import type { Locale } from "@/i18n";
import type { IncomingTelegramMessage } from "./telegram";

/**
 * Contrato entre el webhook y el `TelegramAgent`.
 *
 * Vive en un módulo sin dependencias de Cloudflare para que lo puedan usar
 * tanto el runtime Workers como el adaptador Node y los tests.
 */

/** Payload serializable que recibe la instancia del Agent. */
export interface TelegramUpdatePayload {
  /** `update_id` de Telegram (clave de deduplicación durable). */
  updateId: string;
  /** `chat_id`; también identifica la instancia. */
  chatId: string;
  /** Id estable del usuario que escribe. */
  fromId: string;
  /** Nombre visible, si viene. */
  name: string | null;
  /** Texto ya normalizado por `parseTelegramUpdates`. */
  text: string;
  /** Dueño de la conversación (resuelto en el webhook, nunca desde el body). */
  ownerId: string;
  locale?: Locale;
  brand?: string;
}

/** Respuesta serializable de `TelegramAgent.ingest()`. */
export interface TelegramIngestResult {
  /** `true` si el update quedó encolado; `false` si era un duplicado. */
  accepted: boolean;
  reason: "queued" | "duplicate";
}

/** Nombre estable de la instancia: una por chat. */
export function telegramAgentName(chatId: string): string {
  return `tg:${chatId}`;
}

/** Convierte el mensaje parseado en el payload del Agent. */
export function telegramUpdatePayload(
  message: IncomingTelegramMessage,
  input: { ownerId: string; locale?: Locale; brand?: string },
): TelegramUpdatePayload {
  return {
    updateId: message.id,
    chatId: message.chatId,
    fromId: message.fromId,
    name: message.name,
    text: message.text,
    ownerId: input.ownerId,
    locale: input.locale,
    brand: input.brand,
  };
}
