import { Hono } from "hono";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/lib/server/env";
import { resolveSupportOwner } from "@/lib/server/conversations";
import {
  TELEGRAM_HANDOFF_NOTICE,
  handleTelegramMessage,
} from "@/lib/server/support";
import {
  parseTelegramUpdates,
  sendTelegramText,
  verifyTelegramSecret,
} from "@/lib/server/telegram";
import {
  dispatchTelegramUpdate,
  hasTelegramAgent,
} from "@/lib/server/telegram-dispatch";
import { telegramUpdatePayload } from "@/lib/server/telegram-agent-contract";

const LOCALE = "es";
const BRAND = "el equipo";

function createApp() {
  const app = new Hono<{ Bindings: ServerEnv }>();

  // Webhook de Telegram: una actualización por POST.
  app.post("/api/telegram", async (c) => {
    const header = c.req.header("x-telegram-bot-api-secret-token") ?? null;
    if (!verifyTelegramSecret(c.env, header)) {
      return c.text("forbidden", 403);
    }

    let payload: unknown;
    try {
      payload = await c.req.json();
    } catch {
      return c.text("invalid json", 400);
    }

    // La deduplicación es durable y vive en el Agent, no en este proceso.
    const messages = parseTelegramUpdates(payload);
    if (messages.length === 0) return c.text("ok", 200);

    const ownerId = await resolveSupportOwner(c.env);
    if (!ownerId) return c.text("ok", 200);

    // Camino de producción: encola en el Agent por chat y responde 200 en
    // cuanto el update queda persistido. Si el Agent falla, devolvemos 500
    // para que Telegram reintente (la dedupe evitará duplicados).
    if (hasTelegramAgent()) {
      try {
        for (const message of messages) {
          await dispatchTelegramUpdate(
            c.env,
            telegramUpdatePayload(message, {
              ownerId,
              locale: LOCALE,
              brand: BRAND,
            }),
          );
        }
      } catch (err) {
        console.error("[telegram] no se pudo encolar el update", err);
        return c.text("retry", 500);
      }
      return c.text("ok", 200);
    }

    // Runtime Node (astro dev / build local): sin Durable Objects se procesa
    // en línea, igual que antes de introducir el Agent.
    for (const message of messages) {
      try {
        const result = await handleTelegramMessage(c.env, {
          ownerId,
          from: message.chatId,
          name: message.name,
          text: message.text,
          locale: LOCALE,
          brand: BRAND,
        });
        if (result.reply) {
          await sendTelegramText(c.env, message.chatId, result.reply);
        } else if (result.status === "waiting") {
          await sendTelegramText(
            c.env,
            message.chatId,
            TELEGRAM_HANDOFF_NOTICE,
          );
        }
      } catch (err) {
        console.error("[telegram] no se pudo procesar el mensaje", err);
      }
    }

    return c.text("ok", 200);
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp().fetch(request, getEnv(locals));
