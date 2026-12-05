import type { ServerEnv } from "@/Platform/Env/Env";

const API_BASE = "https://api.telegram.org";
const MAX_MESSAGE_CHARS = 4_096;

export function isTelegramConfigured(env: ServerEnv): boolean {
  return Boolean(env.TELEGRAM_BOT_TOKEN);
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

/**
 * Envía un mensaje y **lanza** si falla. Pensado para el `TelegramAgent`,
 * que envuelve la llamada en `this.retry()` y solo reintenta errores
 * transitorios (red, 429 y 5xx). Los 4xx suelen ser un chat o token inválido.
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
