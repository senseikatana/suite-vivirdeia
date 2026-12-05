import { Hono } from "hono";
import { z } from "zod";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/Platform/Env/Env";
import { requestPublicHandoff } from "@/Features/Support";

const BodySchema = z.object({
  reason: z.string().max(500).optional(),
  name: z.string().max(120).optional(),
  email: z.string().max(200).optional(),
});

function createApp() {
  const app = new Hono<{ Bindings: ServerEnv }>();

  app.post("/api/public/conversations/:id/handoff", async (c) => {
    const id = c.req.param("id");

    let body: unknown = {};
    try {
      body = await c.req.json();
    } catch {
      /* sin cuerpo */
    }
    const parsed = BodySchema.safeParse(body);
    const data = parsed.success ? parsed.data : {};

    const conversation = await requestPublicHandoff(c.env, {
      id,
      reason: data.reason,
      name: data.name,
      email: data.email,
    });
    if (!conversation) return c.json({ error: "No encontrada" }, 404);
    return c.json({ conversation });
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp().fetch(request, getEnv(locals));
