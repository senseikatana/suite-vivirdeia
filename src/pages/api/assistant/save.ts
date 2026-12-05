import { Hono } from "hono";
import { z } from "zod";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/Platform/Env/Env";
import { createProject } from "@/Features/Projects/ProjectsService";

const MessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().max(20_000),
});

const BodySchema = z.object({
  content: z.string().min(1).max(20_000),
  title: z.string().max(120).optional(),
  messages: z.array(MessageSchema).max(40).optional(),
});

/** Deriva un título legible del primer mensaje del usuario o del contenido. */
function deriveTitle(
  messages: { role: string; content: string }[] | undefined,
  content: string,
): string {
  const firstUser = messages?.find((m) => m.role === "user")?.content;
  const source = (firstUser ?? content).replace(/\s+/g, " ").trim();
  if (!source) return "Consulta al asistente";
  return source.length > 100 ? `${source.slice(0, 97)}…` : source;
}

function createApp(locals: App.Locals) {
  const app = new Hono<{ Bindings: ServerEnv }>();

  app.post("/api/assistant/save", async (c) => {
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

    const project = await createProject(c.env, userId, {
      toolSlug: "assistant",
      toolTitle: "Asistente IA",
      title:
        parsed.data.title?.trim() ||
        deriveTitle(parsed.data.messages, parsed.data.content),
      kind: "text",
      prompt: parsed.data.content,
      answers: parsed.data.messages ? { messages: parsed.data.messages } : null,
    });

    if (!project) return c.json({ error: "No se pudo guardar" }, 500);
    return c.json({ project });
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp(locals).fetch(request, getEnv(locals));
