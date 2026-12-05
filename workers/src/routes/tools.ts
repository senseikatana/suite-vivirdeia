import { Hono } from "hono";
import { getAuthSession } from "../middleware/auth-guard";
import { getTool, listToolDefinitions } from "../lib/tools/registry";
import { createAIClient } from "../lib/ai";
import { buildToolMarkdown } from "../lib/ai/markdown";
import type { Bindings } from "../types";
import type { RunToolRequest, ToolAnswers, ToolDefinition } from "../lib/types";

export const tools = new Hono<{ Bindings: Bindings }>();

/**
 * Catálogo público: metadata + preguntas para que el Wizard renderice
 * cualquier herramienta. No expone prompts ni `run()`.
 */
tools.get("/api/tools", (c) => {
  const defs: ToolDefinition[] = listToolDefinitions();
  return c.json({ tools: defs });
});

/**
 * Ejecuta una herramienta. Requiere sesión válida (cookie) — la autenticación
 * se verifica aquí, nunca se acepta un userId del body.
 */
tools.post("/api/tools/:slug/run", async (c) => {
  const session = await getAuthSession(c);
  if (!session) {
    return c.json(
      { slug: c.req.param("slug"), ok: false, error: "Unauthorized" },
      401,
    );
  }

  const slug = c.req.param("slug");
  const tool = getTool(slug);
  if (!tool) {
    return c.json(
      { slug, ok: false, error: `Herramienta desconocida: ${slug}` },
      404,
    );
  }

  let body: RunToolRequest;
  try {
    body = await c.req.json<RunToolRequest>();
  } catch {
    return c.json({ slug, ok: false, error: "Body JSON inválido" }, 400);
  }

  // Validación básica de preguntas requeridas (se puede endurecer con zod).
  const answers: ToolAnswers = body.answers ?? {};
  const missing = tool.questions.filter(
    (q) => q.required && isEmpty(answers[q.id]),
  );
  if (missing.length > 0) {
    return c.json(
      {
        slug,
        ok: false,
        error: `Faltan campos requeridos: ${missing.map((q) => q.id).join(", ")}`,
      },
      422,
    );
  }

  try {
    const ai = createAIClient(c.env);
    const result = await tool.run({
      env: c.env,
      userId: session.user.id,
      ai,
      answers,
      signal: c.req.raw.signal,
    });

    if (tool.output === "json" && result.data !== undefined) {
      try {
        const markdown = await buildToolMarkdown(ai, {
          title: tool.title,
          category: tool.category,
          answers,
          result,
        });
        if (markdown) return c.json({ ...result, markdown });
      } catch (err) {
        console.error(`[tools] no se pudo generar Markdown de ${slug}`, err);
      }
    }

    return c.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return c.json({ slug, ok: false, error: message }, 500);
  }
});

function isEmpty(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    value === "" ||
    (Array.isArray(value) && value.length === 0)
  );
}
