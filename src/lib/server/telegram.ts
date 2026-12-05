import { timingSafeEqual } from "@workers/lib/crypto";
import type { ServerEnv } from "./env";

/**
 * Telegram Bot API (BotFather).
 *
 * - Entrante: webhook `POST` con la actualización del mensaje.
 * - Saliente: respuestas del asistente o de una persona del equipo.
 *
 * Sin `TELEGRAM_BOT_TOKEN`, el canal queda en modo solo-historial: la bandeja
 * sigue funcionando y las respuestas se guardan, pero no se envían.
 */

const API_BASE = "https://api.telegram.org";
const MAX_MESSAGE_CHARS = 4_096;

/** Tamaño máximo aceptado del cuerpo del webhook (~1 MB). */
export const MAX_TELEGRAM_BODY_BYTES = 1_000_000;

/** Máximo de actualizaciones procesadas por petición. */
export const MAX_TELEGRAM_UPDATES = 100;

export function isTelegramConfigured(env: ServerEnv): boolean {
  return Boolean(env.TELEGRAM_BOT_TOKEN);
}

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
 * petición, así que se rechaza (nunca se acepta por omisión). Configura el
 * secreto siempre, también en producción: es la única prueba de que el POST
 * viene de Telegram.
 */
export function verifyTelegramSecret(
  env: ServerEnv,
  header: string | null,
): boolean {
  if (!env.TELEGRAM_WEBHOOK_SECRET) return false;
  if (!header) return false;
  return timingSafeEqual(header, env.TELEGRAM_WEBHOOK_SECRET);
}

function splitText(text: string): string[] {
  if (text.length <= MAX_MESSAGE_CHARS) return [text];
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > MAX_MESSAGE_CHARS) {
    let cut = rest.lastIndexOf("\n", MAX_MESSAGE_CHARS);
    if (cut < MAX_MESSAGE_CHARS * 0.5) cut = MAX_MESSAGE_CHARS;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\n+/, "");
  }
  if (rest) chunks.push(rest);
  return chunks;
}

/** Error de envío a Telegram con la información necesaria para decidir reintentos. */
export class TelegramSendError extends Error {
  /** `true` para fallos transitorios (red, 429, 5xx). */
  readonly retryable: boolean;
  /** Código HTTP de Telegram, si hubo respuesta. */
  readonly status: number | null;

  constructor(
    message: string,
    options: { retryable: boolean; status?: number | null; cause?: unknown },
  ) {
    super(message, { cause: options.cause });
    this.name = "TelegramSendError";
    this.retryable = options.retryable;
    this.status = options.status ?? null;
  }
}

/**
 * Envía un mensaje y **lanza** si falla. Pensado para el `TelegramAgent`,
 * que envuelve la llamada en `this.retry()` y solo reintenta errores
 * transitorios (red, 429 y 5xx). Los 4xx suelen ser un chat o token inválido:
 * reintentarlos no arregla nada.
 */
export async function sendTelegramTextStrict(
  env: ServerEnv,
  chatId: string,
  body: string,
): Promise<void> {
  if (!isTelegramConfigured(env)) {
    throw new TelegramSendError("Telegram no está configurado", {
      retryable: false,
    });
  }

  const text = body.trim();
  if (!text) return;

  for (const chunk of splitText(text)) {
    let response: Response;
    try {
      response = await fetch(
        `${API_BASE}/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text: chunk,
            link_preview_options: { is_disabled: true },
          }),
        },
      );
    } catch (err) {
      console.error("[telegram] error de red", err);
      throw new TelegramSendError("No se pudo contactar con Telegram", {
        retryable: true,
        cause: err,
      });
    }

    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500);
      console.error("[telegram] envío fallido", response.status, detail);
      throw new TelegramSendError(
        `Telegram respondió ${response.status}: ${detail}`,
        {
          retryable: response.status === 429 || response.status >= 500,
          status: response.status,
        },
      );
    }
  }
}

/**
 * Envía un mensaje de texto. Devuelve `false` si el canal no está listo o si
 * el envío falla. Se mantiene para los flujos que no necesitan reintentos
 * (por ejemplo, la respuesta manual del equipo).
 */
export async function sendTelegramText(
  env: ServerEnv,
  chatId: string,
  body: string,
): Promise<boolean> {
  if (!body.trim()) return false;
  try {
    await sendTelegramTextStrict(env, chatId, body);
    return true;
  } catch (err) {
    if (!(err instanceof TelegramSendError)) {
      console.error("[telegram] error inesperado al enviar", err);
    }
    return false;
  }
}

/** Enlace público `t.me` a partir del usuario del bot. */
export function telegramLink(env: ServerEnv): string | null {
  const username = env.TELEGRAM_PUBLIC_USERNAME?.trim().replace(/^@/, "");
  if (!username) return null;
  return `https://t.me/${username}`;
}
