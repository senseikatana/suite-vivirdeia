import { Hono } from "hono";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/lib/server/env";
import {
  listConversations,
  resolveSupportOwner,
  type ConversationStatus,
} from "@/lib/server/conversations";

function parseStatus(value: string | undefined): ConversationStatus | "all" {
  return value === "waiting" ||
    value === "human" ||
    value === "closed" ||
    value === "bot"
    ? value
    : "all";
}

function createApp(locals: App.Locals) {
  const app = new Hono<{ Bindings: ServerEnv }>();

  app.get("/api/team/conversations", async (c) => {
    if (!locals.user?.id) return c.json({ error: "Unauthorized" }, 401);

    const ownerId = (await resolveSupportOwner(c.env)) ?? locals.user.id;
    const conversations = await listConversations(
      c.env,
      ownerId,
      parseStatus(c.req.query("status")),
    );
    return c.json({ conversations });
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp(locals).fetch(request, getEnv(locals));
