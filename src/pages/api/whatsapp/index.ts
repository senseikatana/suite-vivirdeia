import { Hono } from "hono";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/lib/server/env";
import { resolveSupportOwner } from "@/lib/server/conversations";
import { handleWhatsAppMessage } from "@/lib/server/support";
import {
  parseIncomingMessages,
  verifyWhatsAppSignature,
} from "@/lib/server/whatsapp";

/** Ids ya procesados (Meta reintenta el webhook si no responde rápido). */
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

  // Verificación del webhook (Meta envía un GET al guardar la URL).
  app.get("/api/whatsapp", (c) => {
    const mode = c.req.query("hub.mode");
    const token = c.req.query("hub.verify_token");
    const challenge = c.req.query("hub.challenge") ?? "";

    if (
      mode === "subscribe" &&
      token &&
      token === c.env.WHATSAPP_VERIFY_TOKEN
    ) {
      return c.text(challenge, 200);
    }
    return c.text("forbidden", 403);
  });

  // Mensajes entrantes.
  app.post("/api/whatsapp", async (c) => {
    const raw = await c.req.text();
    const signature = c.req.header("x-hub-signature-256") ?? null;

    if (!(await verifyWhatsAppSignature(c.env, raw, signature))) {
      return c.text("invalid signature", 401);
    }

    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      return c.text("invalid json", 400);
    }

    const messages = parseIncomingMessages(payload).filter((message) =>
      remember(message.id),
    );
    if (messages.length === 0) return c.text("ok", 200);

    const ownerId = await resolveSupportOwner(c.env);
    if (!ownerId) return c.text("ok", 200);

    // Se responde 200 cuanto antes: Meta reintenta si tarda.
    for (const message of messages) {
      try {
        await handleWhatsAppMessage(c.env, {
          ownerId,
          from: message.from,
          name: message.name,
          text: message.text,
          locale: "es",
          brand: "el equipo",
        });
      } catch (err) {
        console.error("[whatsapp] no se pudo procesar el mensaje", err);
      }
    }

    return c.text("ok", 200);
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp().fetch(request, getEnv(locals));
