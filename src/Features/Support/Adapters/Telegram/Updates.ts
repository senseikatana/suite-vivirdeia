import { timingSafeEqual } from "@workers/lib/crypto";
import type { ServerEnv } from "@/Platform/Env/Env";

/** Tamaño máximo aceptado del cuerpo del webhook (~1 MB). */
export const MAX_TELEGRAM_BODY_BYTES = 1_000_000;

/** Máximo de actualizaciones procesadas por petición. */
export const MAX_TELEGRAM_UPDATES = 100;

export interface IncomingTelegramMessage {
  /** `chat_id` al que hay que responder. */
  chatId: string;
  /** Id del usuario de Telegram (estable por persona). */
  fromId: string;
  /** Nombre visible, si viene. */
  name: string | null;
  /** @usuario, si viene. */
  username: string | null;
  /** Texto del mensaje. */
  text: string;
  /** Id único de la actualización (para deduplicar). */
  id: string;
}

interface TelegramUser {
  id?: number;
  first_name?: string;
  last_name?: string;
  username?: string;
}

interface TelegramMessage {
  message_id?: number;
  from?: TelegramUser;
  chat?: { id?: number };
  text?: string;
}

interface TelegramUpdate {
  update_id?: number;
  message?: TelegramMessage;
  edited_message?: TelegramMessage;
}

function fullName(user: TelegramUser | undefined): string | null {
  if (!user) return null;
  const name = [user.first_name, user.last_name]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");
  return name || user.username?.trim() || null;
}

/**
 * Normaliza el mensaje. Telegram entrega una única actualización por webhook,
 * pero se acepta también un array (respuesta de `getUpdates`) por comodidad.
 */
export function parseTelegramUpdates(
  payload: unknown,
): IncomingTelegramMessage[] {
  const raw = payload as TelegramUpdate | TelegramUpdate[] | null;
  const updates = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const out: IncomingTelegramMessage[] = [];

  for (const update of updates) {
    const message = update?.message ?? update?.edited_message;
    const chatId = message?.chat?.id;
    if (!message || chatId === undefined) continue;

    const text = message.text?.trim();
    if (!text) continue;

    // `/start` (y `/start payload`) abre la conversación como un saludo.
    if (/^\/start(?:@\w+)?(?:\s|$)/.test(text)) {
      out.push({
        chatId: String(chatId),
        fromId: String(message.from?.id ?? chatId),
        name: fullName(message.from),
        username: message.from?.username ?? null,
        text: "Hola",
        id: String(update.update_id ?? `${chatId}:${message.message_id}`),
      });
      continue;
    }
    // El resto de comandos (`/help`, `/settings`…) se ignoran.
    if (text.startsWith("/")) continue;

    out.push({
      chatId: String(chatId),
      fromId: String(message.from?.id ?? chatId),
      name: fullName(message.from),
      username: message.from?.username ?? null,
      text,
      id: String(update.update_id ?? `${chatId}:${message.message_id}`),
    });
  }

  return out;
}

/**
 * Comprueba `X-Telegram-Bot-Api-Secret-Token`.
 *
 * **Fail-closed:** sin `TELEGRAM_WEBHOOK_SECRET` no hay forma de autenticar la
 * petición, así que se rechaza (nunca se acepta por omisión).
 */
export function verifyTelegramSecret(
  env: ServerEnv,
  header: string | null,
): boolean {
  if (!env.TELEGRAM_WEBHOOK_SECRET) return false;
  if (!header) return false;
  return timingSafeEqual(header, env.TELEGRAM_WEBHOOK_SECRET);
}
