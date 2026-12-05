import { Hono } from "hono";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/Platform/Env/Env";
import { listProjects } from "@/Features/Projects/ProjectsService";

function createApp(locals: App.Locals) {
  const app = new Hono<{ Bindings: ServerEnv }>();

  app.get("/api/projects", async (c) => {
    const userId = locals.user?.id;
    if (!userId) return c.json({ error: "Unauthorized" }, 401);

    const toolSlug = c.req.query("tool") || undefined;
    const limitRaw = Number(c.req.query("limit") ?? "50");
    const limit = Number.isFinite(limitRaw)
      ? Math.min(Math.max(Math.trunc(limitRaw), 1), 200)
      : 50;

    return c.json({
      projects: await listProjects(c.env, userId, { toolSlug, limit }),
    });
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp(locals).fetch(request, getEnv(locals));
