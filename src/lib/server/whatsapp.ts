import type { ServerEnv } from "./env";

/**
 * WhatsApp Cloud API (Meta).
 *
 * - Entrante: webhook `GET` (verificación) y `POST` (mensajes).
 * - Saliente: respuestas del asistente o de una persona del equipo.
 *
 * Sin credenciales configuradas, el canal queda en modo solo-historial: la
 * bandeja sigue funcionando y las respuestas se guardan, pero no se envían.
 */

const GRAPH_VERSION = "v21.0";

export function isWhatsAppConfigured(env: ServerEnv): boolean {
  return Boolean(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID);
}

export interface IncomingWhatsAppMessage {
  /** Número del visitante en formato E.164 (sin `+`). */
  from: string;
  /** Nombre de perfil de WhatsApp, si viene. */
  name: string | null;
  /** Texto del mensaje. */
  text: string;
  /** Id del mensaje (para deduplicar). */
  id: string;
}

interface WhatsAppWebhookPayload {
  entry?: {
    changes?: {
      value?: {
        contacts?: { profile?: { name?: string }; wa_id?: string }[];
        messages?: {
          id?: string;
          from?: string;
          type?: string;
          text?: { body?: string };
        }[];
      };
    }[];
  }[];
}

/** Extrae los mensajes de texto entrantes del payload del webhook. */
export function parseIncomingMessages(
  payload: unknown,
): IncomingWhatsAppMessage[] {
  const body = payload as WhatsAppWebhookPayload;
  const out: IncomingWhatsAppMessage[] = [];

  for (const entry of body?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      const name = value?.contacts?.[0]?.profile?.name ?? null;
      for (const message of value?.messages ?? []) {
        if (message.type !== "text") continue;
        const text = message.text?.body?.trim();
        if (!text || !message.from) continue;
        out.push({
          from: message.from,
          name,
          text,
          id: message.id ?? crypto.randomUUID(),
        });
      }
    }
  }

  return out;
}

/** Comprueba la firma `X-Hub-Signature-256` con el app secret. */
export async function verifyWhatsAppSignature(
  env: ServerEnv,
  rawBody: string,
  signature: string | null,
): Promise<boolean> {
  if (!env.WHATSAPP_APP_SECRET) return true; // sin secreto, no se puede verificar
  if (!signature?.startsWith("sha256=")) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(env.WHATSAPP_APP_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(rawBody),
  );
  const expected = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  const received = signature.slice("sha256=".length).toLowerCase();
  if (received.length !== expected.length) return false;

  // Comparación en tiempo constante.
  let diff = 0;
  for (let i = 0; i < received.length; i += 1) {
    diff |= received.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

/** Envía un mensaje de texto. Devuelve `false` si el canal no está listo. */
export async function sendWhatsAppText(
  env: ServerEnv,
  to: string,
  body: string,
): Promise<boolean> {
  if (!isWhatsAppConfigured(env)) return false;
  const text = body.trim().slice(0, 4_000);
  if (!text) return false;

  try {
    const response = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to,
          type: "text",
          text: { body: text },
        }),
      },
    );

    if (!response.ok) {
      console.error(
        "[whatsapp] envío fallido",
        response.status,
        (await response.text()).slice(0, 500),
      );
      return false;
    }
    return true;
  } catch (err) {
    console.error("[whatsapp] error de red", err);
    return false;
  }
}

/** Enlace público `wa.me` a partir del número configurado. */
export function whatsappLink(env: ServerEnv, text?: string): string | null {
  const number = env.WHATSAPP_PUBLIC_NUMBER?.replace(/[^\d]/g, "");
  if (!number) return null;
  const query = text ? `?text=${encodeURIComponent(text)}` : "";
  return `https://wa.me/${number}${query}`;
}
