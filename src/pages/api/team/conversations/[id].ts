import { Hono } from "hono";
import { z } from "zod";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/Platform/Env/Env";
import {
  applyTeamActionFor,
  getTeamConversationFor,
  isSupportAgent,
  resolveSupportOwnerId,
} from "@/Features/Support";

const BodySchema = z.object({
  action: z.enum(["take", "close", "reopen", "reply"]),
  content: z.string().max(4_000).optional(),
});

function serialize<T extends { messages: { createdAt: Date }[] }>(
  conversation: T,
) {
  return {
    ...conversation,
    messages: conversation.messages.map((message) => ({
      ...message,
      createdAt: message.createdAt.toISOString(),
    })),
  };
}

function createApp(locals: App.Locals) {
  const app = new Hono<{ Bindings: ServerEnv }>();

  app.get("/api/team/conversations/:id", async (c) => {
    if (!locals.user?.id) return c.json({ error: "Unauthorized" }, 401);
    if (!(await isSupportAgent(c.env, locals.user))) {
      return c.json({ error: "Forbidden" }, 403);
    }

    const ownerId = await resolveSupportOwnerId(c.env);
    if (!ownerId) return c.json({ error: "No encontrada" }, 404);

    const conversation = await getTeamConversationFor(c.env, {
      ownerId,
      id: c.req.param("id"),
    });
    if (!conversation) return c.json({ error: "No encontrada" }, 404);
    return c.json({ conversation: serialize(conversation) });
  });

  app.post("/api/team/conversations/:id", async (c) => {
    if (!locals.user?.id) return c.json({ error: "Unauthorized" }, 401);
    if (!(await isSupportAgent(c.env, locals.user))) {
      return c.json({ error: "Forbidden" }, 403);
    }

    const ownerId = await resolveSupportOwnerId(c.env);
    if (!ownerId) return c.json({ error: "No encontrada" }, 404);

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

    const result = await applyTeamActionFor(c.env, {
      ownerId,
      id: c.req.param("id"),
      action: parsed.data.action,
      content: parsed.data.content,
    });

    if (!result.ok) {
      if (result.error === "not_found") {
        return c.json({ error: "No encontrada" }, 404);
      }
      if (result.error === "empty") {
        return c.json({ error: "Respuesta vacía" }, 400);
      }
      return c.json({ error: "La conversación está cerrada." }, 409);
    }

    return c.json({
      conversation: serialize(result.conversation),
      telegramConfigured: Boolean(c.env.TELEGRAM_BOT_TOKEN),
    });
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp(locals).fetch(request, getEnv(locals));
