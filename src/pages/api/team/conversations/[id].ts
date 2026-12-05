import { Hono } from "hono";
import { z } from "zod";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/lib/server/env";
import {
  addMessage,
  getConversation,
  isSupportAgent,
  listMessages,
  resolveSupportOwner,
  setConversationStatus,
} from "@/lib/server/conversations";
import { sendTelegramText } from "@/lib/server/telegram";

const BodySchema = z.object({
  action: z.enum(["take", "close", "reopen", "reply"]),
  content: z.string().max(4_000).optional(),
});

function createApp(locals: App.Locals) {
  const app = new Hono<{ Bindings: ServerEnv }>();

  app.get("/api/team/conversations/:id", async (c) => {
    if (!locals.user?.id) return c.json({ error: "Unauthorized" }, 401);
    if (!(await isSupportAgent(c.env, locals.user))) {
      return c.json({ error: "Forbidden" }, 403);
    }

    const record = await getConversation(c.env, c.req.param("id"));
    if (!record) return c.json({ error: "No encontrada" }, 404);

    const ownerId = await resolveSupportOwner(c.env);
    if (!ownerId || record.ownerId !== ownerId) {
      return c.json({ error: "No encontrada" }, 404);
    }

    const messages = await listMessages(c.env, record.id, 300);
    return c.json({
      conversation: {
        ...record,
        messages: messages.map((message) => ({
          ...message,
          createdAt: message.createdAt.toISOString(),
        })),
      },
    });
  });

  app.post("/api/team/conversations/:id", async (c) => {
    if (!locals.user?.id) return c.json({ error: "Unauthorized" }, 401);
    if (!(await isSupportAgent(c.env, locals.user))) {
      return c.json({ error: "Forbidden" }, 403);
    }

    const record = await getConversation(c.env, c.req.param("id"));
    if (!record) return c.json({ error: "No encontrada" }, 404);

    const ownerId = await resolveSupportOwner(c.env);
    if (!ownerId || record.ownerId !== ownerId) {
      return c.json({ error: "No encontrada" }, 404);
    }

    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: "Body JSON inválido" }, 400);
    }
    const parsed = BodySchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ error: "Datos inválidos" }, 400);
    }

    const { action, content } = parsed.data;

    if (action === "take") {
      await setConversationStatus(c.env, record.id, "human");
    } else if (action === "close") {
      await setConversationStatus(c.env, record.id, "closed");
    } else if (action === "reopen") {
      await setConversationStatus(c.env, record.id, "bot");
    } else {
      const text = content?.trim();
      if (!text) return c.json({ error: "Respuesta vacía" }, 400);
      if (record.status === "closed") {
        return c.json({ error: "La conversación está cerrada." }, 409);
      }
      await addMessage(c.env, record.id, "human", text);
      if (record.status === "bot" || record.status === "waiting") {
        await setConversationStatus(c.env, record.id, "human");
      }
      if (record.channel === "telegram") {
        await sendTelegramText(c.env, record.externalId, text);
      }
    }

    const updated = (await getConversation(c.env, record.id)) ?? record;
    const messages = await listMessages(c.env, record.id, 300);
    return c.json({
      conversation: {
        ...updated,
        messages: messages.map((message) => ({
          ...message,
          createdAt: message.createdAt.toISOString(),
        })),
      },
      telegramConfigured: Boolean(c.env.TELEGRAM_BOT_TOKEN),
    });
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp(locals).fetch(request, getEnv(locals));
