import { Hono } from "hono";
import { z } from "zod";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/lib/server/env";
import { getProjectContext } from "@/lib/server/project-context";
import { fetchSiteContext } from "@workers/lib/context/site";

const BodySchema = z.object({ url: z.string().min(1).max(2_048) });

function createApp(locals: App.Locals) {
  const app = new Hono<{ Bindings: ServerEnv }>();

  /** Estado del contexto del proyecto (qué archivos se han detectado). */
  app.get("/api/assistant/context", async (c) => {
    const userId = locals.user?.id;
    if (!userId) return c.json({ error: "Unauthorized" }, 401);

    const project = await getProjectContext();
    return c.json({
      project: { files: project.files, chars: project.text.length },
    });
  });

  /** Lee una URL y devuelve un resumen estructural para el rediseño. */
  app.post("/api/assistant/context", async (c) => {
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

    const site = await fetchSiteContext(parsed.data.url);
    if (!site.ok) {
      return c.json({ error: site.error ?? "No se pudo leer la URL." }, 400);
    }

    return c.json({
      site: {
        url: site.finalUrl ?? site.url,
        title: site.title ?? site.url,
        description: site.description ?? null,
        siteName: site.siteName ?? null,
        lang: site.lang ?? null,
        headings: site.headings.slice(0, 20),
        links: site.links.slice(0, 20),
        buttons: site.buttons,
        forms: site.forms,
        images: site.images,
        chars: site.text.length,
        excerpt: site.text.slice(0, 600),
      },
    });
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp(locals).fetch(request, getEnv(locals));
