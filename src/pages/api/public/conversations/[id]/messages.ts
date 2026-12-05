import { Hono } from "hono";
import { z } from "zod";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/lib/server/env";
import { isLocale, type Locale } from "@/i18n";
import { handleVisitorMessage, RateLimitError } from "@/lib/server/support";

const BodySchema = z.object({
  content: z.string().min(1).max(4_000),
  locale: z.string().max(10).optional(),
  name: z.string().max(120).optional(),
  email: z.string().max(200).optional(),
  requestHuman: z.boolean().optional(),
});

function createApp() {
  const app = new Hono<{ Bindings: ServerEnv }>();

  app.post("/api/public/conversations/:id/messages", async (c) => {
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

    const locale = isLocale(parsed.data.locale)
      ? (parsed.data.locale as Locale)
      : undefined;

    try {
      const conversation = await handleVisitorMessage(c.env, {
        id: c.req.param("id"),
        content: parsed.data.content,
        locale,
        name: parsed.data.name,
        email: parsed.data.email,
        requestHuman: parsed.data.requestHuman,
      });

      if (!conversation) return c.json({ error: "No encontrada" }, 404);
      return c.json({ conversation });
    } catch (err) {
      if (err instanceof RateLimitError) {
        return c.json({ error: "rate_limited" }, 429);
      }
      console.error("[support] fallo al responder", err);
      return c.json({ error: "No se pudo enviar el mensaje." }, 500);
    }
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp().fetch(request, getEnv(locals));
