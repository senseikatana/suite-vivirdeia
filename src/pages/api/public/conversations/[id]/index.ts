import { Hono } from "hono";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/lib/server/env";
import { readConversation } from "@/lib/server/support";

function createApp() {
  const app = new Hono<{ Bindings: ServerEnv }>();

  app.get("/api/public/conversations/:id", async (c) => {
    const conversation = await readConversation(c.env, c.req.param("id"));
    if (!conversation) return c.json({ error: "No encontrada" }, 404);
    return c.json({ conversation });
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp().fetch(request, getEnv(locals));
