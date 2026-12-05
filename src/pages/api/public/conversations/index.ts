import { Hono } from "hono";
import { z } from "zod";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/lib/server/env";
import { resolveSupportOwner } from "@/lib/server/conversations";
import { openConversation, RateLimitError } from "@/lib/server/support";

const BodySchema = z.object({
  externalId: z.string().min(8).max(120),
  name: z.string().max(120).optional(),
  email: z.string().max(200).optional(),
  phone: z.string().max(40).optional(),
});

function createApp() {
  const app = new Hono<{ Bindings: ServerEnv }>();

  app.post("/api/public/conversations", async (c) => {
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

    const ownerId = await resolveSupportOwner(c.env);
    if (!ownerId) {
      return c.json({ error: "La ayuda aún no está disponible." }, 503);
    }

    try {
      const conversation = await openConversation(c.env, {
        ownerId,
        externalId: parsed.data.externalId,
        name: parsed.data.name,
        email: parsed.data.email,
        phone: parsed.data.phone,
      });
      return c.json({ conversation });
    } catch (err) {
      if (err instanceof RateLimitError) {
        return c.json({ error: "rate_limited" }, 429);
      }
      console.error("[support] no se pudo abrir la conversación", err);
      return c.json({ error: "No se pudo abrir la conversación." }, 500);
    }
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp().fetch(request, getEnv(locals));
