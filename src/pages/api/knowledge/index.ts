import { Hono } from "hono";
import { z } from "zod";
import type { APIRoute } from "astro";
import {
  fetchSiteContext,
  siteContextToPrompt,
} from "@workers/lib/context/site";
import { getEnv, type ServerEnv } from "@/lib/server/env";
import { createKnowledgeDoc, listKnowledgeDocs } from "@/lib/server/knowledge";

const BodySchema = z.object({
  title: z.string().max(160).optional(),
  content: z.string().max(200_000).optional(),
  sourceUrl: z.string().max(2_048).optional(),
  tags: z.string().max(200).optional(),
  enabled: z.boolean().optional(),
  visibility: z.enum(["private", "public"]).optional(),
});

function createApp(locals: App.Locals) {
  const app = new Hono<{ Bindings: ServerEnv }>();

  app.get("/api/knowledge", async (c) => {
    const userId = locals.user?.id;
    if (!userId) return c.json({ error: "Unauthorized" }, 401);

    return c.json({ documents: await listKnowledgeDocs(c.env, userId) });
  });

  app.post("/api/knowledge", async (c) => {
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

    let title = parsed.data.title?.trim() ?? "";
    let content = parsed.data.content?.trim() ?? "";
    let sourceUrl = parsed.data.sourceUrl?.trim() ?? "";

    // Importación desde URL: reutiliza el extractor del asistente.
    if (!content && sourceUrl) {
      const site = await fetchSiteContext(sourceUrl);
      if (!site.ok) {
        return c.json({ error: site.error ?? "No se pudo leer la URL." }, 400);
      }
      content = siteContextToPrompt(site).trim();
      title ||= site.title ?? site.siteName ?? sourceUrl;
      sourceUrl = site.finalUrl ?? sourceUrl;
    }

    if (!content) {
      return c.json(
        { error: "Añade contenido o una URL de la que importarlo." },
        400,
      );
    }

    const document = await createKnowledgeDoc(c.env, userId, {
      title: title || sourceUrl || content.slice(0, 80),
      content: content.slice(0, 200_000),
      sourceUrl: sourceUrl || null,
      tags: parsed.data.tags?.trim() || null,
      enabled: parsed.data.enabled ?? true,
      visibility: parsed.data.visibility,
    });

    if (!document) {
      return c.json({ error: "No se pudo guardar el documento." }, 500);
    }

    return c.json({ document }, 201);
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp(locals).fetch(request, getEnv(locals));
