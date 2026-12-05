import { Hono } from "hono";
import { z } from "zod";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/Platform/Env/Env";
import {
  WebhookError,
  createWebhook,
  deleteWebhook,
  listWebhooks,
  setWebhookActive,
} from "@/Features/Webhooks/Adapters/WebhookStore";

const BodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), url: z.string().min(1).max(2048) }),
  z.object({
    action: z.literal("update"),
    id: z.string().min(1),
    active: z.boolean(),
  }),
  z.object({ action: z.literal("delete"), id: z.string().min(1) }),
]);

function createApp(locals: App.Locals) {
  const app = new Hono<{ Bindings: ServerEnv }>();

  app.get("/api/integrations/webhook", async (c) => {
    const userId = locals.user?.id;
    if (!userId) return c.json({ error: "Unauthorized" }, 401);

    try {
      return c.json({ webhooks: await listWebhooks(c.env, userId) });
    } catch (err) {
      console.error("[webhooks] list", err);
      return c.json({ error: "Error interno" }, 500);
    }
  });

  app.post("/api/integrations/webhook", async (c) => {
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
      switch (parsed.data.action) {
        case "create":
          return c.json(
            { webhook: await createWebhook(c.env, userId, parsed.data.url) },
            201,
          );
        case "update":
          return c.json({
            webhook: await setWebhookActive(
              c.env,
              userId,
              parsed.data.id,
              parsed.data.active,
            ),
          });
        case "delete":
          return c.json(await deleteWebhook(c.env, userId, parsed.data.id));
      }
    } catch (err) {
      if (err instanceof WebhookError) {
        return c.json({ error: err.message }, err.status as 400);
      }
      console.error("[webhooks]", err);
      return c.json({ error: "Error interno" }, 500);
    }
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp(locals).fetch(request, getEnv(locals));
