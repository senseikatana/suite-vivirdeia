import { Hono } from "hono";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/Platform/Env/Env";
import {
  isSupportAgent,
  listTeamConversationsFor,
  resolveSupportOwnerId,
  type ConversationStatus,
} from "@/Features/Support";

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

    // Autorización real: la sesión no basta. Solo el dueño de los datos o un
    // email de `SUPPORT_AGENT_EMAILS` puede ver la bandeja del equipo.
    if (!(await isSupportAgent(c.env, locals.user))) {
      return c.json({ error: "Forbidden" }, 403);
    }

    // `resolveSupportOwner` sigue siendo la fuente de propiedad de los datos
    // (qué `owner_id` se lista), no la identidad del usuario de la sesión.
    const ownerId = await resolveSupportOwnerId(c.env);
    if (!ownerId) return c.json({ conversations: [] });

    const conversations = await listTeamConversationsFor(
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
