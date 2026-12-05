import { Hono } from "hono";
import { z } from "zod";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/Platform/Env/Env";
import { runAssistant } from "@/Features/Assistant";

const MessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(8_000),
});

const BodySchema = z.object({
  messages: z.array(MessageSchema).min(1).max(20),
  url: z.string().max(2_048).optional(),
  useProjectContext: z.boolean().optional(),
  useKnowledge: z.boolean().optional(),
  page: z
    .object({
      path: z.string().max(2_048).optional(),
      title: z.string().max(300).optional(),
    })
    .optional(),
  userName: z.string().trim().max(60).optional(),
});

function createApp(locals: App.Locals) {
  const app = new Hono<{ Bindings: ServerEnv }>();

  app.post("/api/assistant", async (c) => {
    const userId = locals.user?.id;
    if (!userId) return c.json({ error: "Unauthorized" }, 401);

    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: "Body JSON inválido" }, 400);
    }

    const parsed = BodySchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: "Datos inválidos", issues: parsed.error.issues },
        400,
      );
    }

    try {
      const result = await runAssistant(c.env, {
        userId,
        messages: parsed.data.messages,
        url: parsed.data.url,
        useProjectContext: parsed.data.useProjectContext,
        useKnowledge: parsed.data.useKnowledge,
        page: parsed.data.page,
        userName: parsed.data.userName,
        signal: c.req.raw.signal,
      });
      return c.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[assistant] fallo", err);
      return c.json({ error: message }, 500);
    }
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp(locals).fetch(request, getEnv(locals));
