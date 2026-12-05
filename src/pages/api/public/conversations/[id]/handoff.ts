import { Hono } from "hono";
import { z } from "zod";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/lib/server/env";
import { getConversation, setVisitorContact } from "@/lib/server/conversations";
import { escalate, readConversation } from "@/lib/server/support";

const BodySchema = z.object({
  reason: z.string().max(500).optional(),
  name: z.string().max(120).optional(),
  email: z.string().max(200).optional(),
});

function createApp() {
  const app = new Hono<{ Bindings: ServerEnv }>();

  app.post("/api/public/conversations/:id/handoff", async (c) => {
    const id = c.req.param("id");
    const record = await getConversation(c.env, id);
    if (!record) return c.json({ error: "No encontrada" }, 404);

    let body: unknown = {};
    try {
      body = await c.req.json();
    } catch {
      /* sin cuerpo */
    }
    const parsed = BodySchema.safeParse(body);
    const data = parsed.success ? parsed.data : {};

    if (data.name !== undefined || data.email !== undefined) {
      await setVisitorContact(c.env, id, {
        name: data.name,
        email: data.email,
      });
    }

    await escalate(c.env, record, data.reason ?? "visitor_request");
    const conversation = await readConversation(c.env, id);
    return c.json({ conversation });
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp().fetch(request, getEnv(locals));
