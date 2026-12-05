import { Hono } from "hono";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/lib/server/env";
import { resolveSupportOwner } from "@/lib/server/conversations";
import { handleTelegramMessage } from "@/lib/server/support";
import {
  parseTelegramUpdates,
  verifyTelegramSecret,
} from "@/lib/server/telegram";

/** Ids ya procesados (Telegram reintenta si no recibe 200). */
const seen = new Set<string>();

function remember(id: string): boolean {
  if (seen.has(id)) return false;
  seen.add(id);
  if (seen.size > 500) {
    const first = seen.values().next().value;
    if (first) seen.delete(first);
  }
  return true;
}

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

    const messages = parseTelegramUpdates(payload).filter((message) =>
      remember(message.id),
    );
    if (messages.length === 0) return c.text("ok", 200);

    const ownerId = await resolveSupportOwner(c.env);
    if (!ownerId) return c.text("ok", 200);

    for (const message of messages) {
      try {
        await handleTelegramMessage(c.env, {
          ownerId,
          from: message.chatId,
          name: message.name,
          text: message.text,
          locale: "es",
          brand: "el equipo",
        });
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
