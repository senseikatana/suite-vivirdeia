import { Hono } from "hono";
import { z } from "zod";
import type { APIRoute } from "astro";
import { createAIClient } from "@workers/lib/ai";
import { buildToolMarkdown } from "@workers/lib/ai/markdown";
import type { ToolAnswers } from "@shared/types";
import { getEnv, type ServerEnv } from "@/Platform/Env/Env";
import { getTool } from "@/Features/Tools";
import { logToolRun } from "@/Features/Activity/ActivityService";
import { saveProject } from "@/Features/Projects/ProjectsService";
import { getProjectContext } from "@/Features/Assistant";

const AnswerValue = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.string()),
]);

const BodySchema = z.object({
  answers: z.record(z.string(), AnswerValue).default({}),
});

function isEmpty(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    value === "" ||
    (Array.isArray(value) && value.length === 0)
  );
}

/** App Hono (portable a Cloudflare Workers) para ejecutar una herramienta. */
function createApp(locals: App.Locals) {
  const app = new Hono<{ Bindings: ServerEnv }>();

  app.post("/api/tools/:slug", async (c) => {
    const slug = c.req.param("slug");
    const tool = getTool(slug);

    if (!tool) {
      return c.json(
        { slug, ok: false, error: `Herramienta desconocida: ${slug}` },
        404,
      );
    }

    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ slug, ok: false, error: "Body JSON inválido" }, 400);
    }

    const parsed = BodySchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          slug,
          ok: false,
          error: "Datos inválidos",
          issues: parsed.error.issues,
        },
        400,
      );
    }

    const answers = parsed.data.answers as ToolAnswers;
    const missing = tool.questions.filter(
      (q) => q.required && isEmpty(answers[q.id]),
    );
    if (missing.length > 0) {
      return c.json(
        {
          slug,
          ok: false,
          error: `Faltan campos requeridos: ${missing
            .map((q) => q.id)
            .join(", ")}`,
        },
        400,
      );
    }

    const userId = locals.user?.id;
    if (!userId) {
      return c.json({ slug, ok: false, error: "Unauthorized" }, 401);
    }

    try {
      const ai = createAIClient(c.env);
      // Contexto del proyecto local (AGENTS.md/README.md), cacheado 15 s.
      // Si no existe, la herramienta funciona igual.
      const project = await getProjectContext();
      const result = await tool.run({
        env: c.env,
        userId,
        ai,
        answers,
        projectContext: project.text || undefined,
        signal: c.req.raw.signal,
      });

      // El asistente convierte la salida estructurada en Markdown con contenido
      // sugerido. Es best-effort: si falla, se devuelve el JSON original.
      let enriched = result;
      if (tool.output === "json" && result.data !== undefined) {
        try {
          const markdown = await buildToolMarkdown(ai, {
            title: tool.title,
            category: tool.category,
            answers,
            result,
          });
          if (markdown) enriched = { ...result, markdown };
        } catch (err) {
          console.error(`[tools] no se pudo generar Markdown de ${slug}`, err);
        }
      }

      // Activity log: best-effort, no bloquea la respuesta si falla.
      await logToolRun(c.env, userId, tool, enriched);

      // Guardado automático como proyecto reutilizable (prompt/Markdown/JSON).
      const saved = await saveProject(c.env, userId, {
        tool,
        answers,
        result: enriched,
      });

      return c.json(saved ? { ...enriched, projectId: saved.id } : enriched);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[tools] fallo ejecutando ${slug}`, err);
      return c.json({ slug, ok: false, error: message }, 500);
    }
  });

  return app;
}

export const POST: APIRoute = ({ request, locals }) =>
  createApp(locals).fetch(request, getEnv(locals));
