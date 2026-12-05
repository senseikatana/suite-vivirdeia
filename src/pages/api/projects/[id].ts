import { Hono } from "hono";
import { z } from "zod";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/Platform/Env/Env";
import {
  deleteProject,
  renameProject,
} from "@/Features/Projects/ProjectsService";

const PatchSchema = z.object({ title: z.string().min(1).max(120) });

function createApp(locals: App.Locals) {
  const app = new Hono<{ Bindings: ServerEnv }>();

  app.patch("/api/projects/:id", async (c) => {
    const userId = locals.user?.id;
    if (!userId) return c.json({ error: "Unauthorized" }, 401);

    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: "Body JSON inválido" }, 400);
    }

    const parsed = PatchSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: "Datos inválidos", issues: parsed.error.issues },
        400,
      );
    }

    const project = await renameProject(
      c.env,
      userId,
      c.req.param("id"),
      parsed.data.title,
    );
    if (!project) return c.json({ error: "Proyecto no encontrado" }, 404);
    return c.json({ project });
  });

  app.delete("/api/projects/:id", async (c) => {
    const userId = locals.user?.id;
    if (!userId) return c.json({ error: "Unauthorized" }, 401);

    const ok = await deleteProject(c.env, userId, c.req.param("id"));
    if (!ok) return c.json({ error: "Proyecto no encontrado" }, 404);
    return c.json({ ok: true });
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp(locals).fetch(request, getEnv(locals));
