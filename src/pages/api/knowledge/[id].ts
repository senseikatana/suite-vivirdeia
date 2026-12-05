import { Hono } from "hono";
import { z } from "zod";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/lib/server/env";
import {
  deleteKnowledgeDoc,
  getKnowledgeDoc,
  updateKnowledgeDoc,
} from "@/lib/server/knowledge";

const PatchSchema = z
  .object({
    title: z.string().min(1).max(160).optional(),
    content: z.string().min(1).max(200_000).optional(),
    sourceUrl: z.string().max(2_048).nullable().optional(),
    tags: z.string().max(200).nullable().optional(),
    enabled: z.boolean().optional(),
    visibility: z.enum(["private", "public"]).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "No hay cambios que aplicar.",
  });

function createApp(locals: App.Locals) {
  const app = new Hono<{ Bindings: ServerEnv }>();

  app.get("/api/knowledge/:id", async (c) => {
    const userId = locals.user?.id;
    if (!userId) return c.json({ error: "Unauthorized" }, 401);

    const document = await getKnowledgeDoc(c.env, userId, c.req.param("id"));
    if (!document) return c.json({ error: "Documento no encontrado" }, 404);
    return c.json({ document });
  });

  app.patch("/api/knowledge/:id", async (c) => {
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

    const document = await updateKnowledgeDoc(
      c.env,
      userId,
      c.req.param("id"),
      parsed.data,
    );
    if (!document) return c.json({ error: "Documento no encontrado" }, 404);
    return c.json({ document });
  });

  app.delete("/api/knowledge/:id", async (c) => {
    const userId = locals.user?.id;
    if (!userId) return c.json({ error: "Unauthorized" }, 401);

    const ok = await deleteKnowledgeDoc(c.env, userId, c.req.param("id"));
    if (!ok) return c.json({ error: "Documento no encontrado" }, 404);
    return c.json({ ok: true });
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp(locals).fetch(request, getEnv(locals));
