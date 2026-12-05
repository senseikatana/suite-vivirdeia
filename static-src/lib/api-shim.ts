/**
 * Shim de API para el build estático.
 *
 * Los componentes existentes llaman a `/api/*` como si hubiera servidor. Este
 * módulo intercepta esas peticiones (mismo origen) y las resuelve con
 * `localStorage` + el registry de herramientas + el motor de IA del navegador.
 *
 * Se instala una sola vez, antes de montar la app.
 */
import type { ToolAnswers } from "@shared/types";
import { getAIConfig } from "./ai-config";
import { runAssistantBrowser } from "./browser-assistant";
import { getBrowserProjectContext } from "./browser-context";
import { fetchSiteContextBrowser } from "./browser-site";
import {
  AuthError,
  getSessionUser,
  requireUser,
  signIn,
  signOut,
  signUp,
  updateUserName,
} from "./local-auth";
import {
  activityCount,
  createCrm,
  createProject,
  deleteCrm,
  deleteProject,
  getProject,
  isCrmTable,
  listCrm,
  listProjects,
  renameProject,
  updateCrm,
} from "./local-data";
import { listDefinitions, runToolLocal } from "./run-tool";

declare global {
  interface Window {
    __suiteFetchShim?: boolean;
  }
}

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function statusFor(err: unknown): number {
  return err instanceof AuthError ? err.status : 500;
}

async function readJson<T>(req: Request): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}

function deriveTitle(
  messages: { role: string; content: string }[] | undefined,
  content: string,
): string {
  const firstUser = messages?.find((m) => m.role === "user")?.content;
  const source = (firstUser ?? content).replace(/\s+/g, " ").trim();
  if (!source) return "Consulta al asistente";
  return source.length > 100 ? `${source.slice(0, 97)}…` : source;
}

async function handleApi(req: Request, url: URL): Promise<Response> {
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = req.method.toUpperCase();

  // ---------------------------------------------------------------------
  // Auth local
  // ---------------------------------------------------------------------
  if (path === "/api/auth/sign-up/email" && method === "POST") {
    const body = await readJson<{
      name?: string;
      email?: string;
      password?: string;
    }>(req);
    if (!body) return json({ message: "Body JSON inválido" }, 400);
    try {
      const user = await signUp({
        name: body.name ?? "",
        email: body.email ?? "",
        password: body.password ?? "",
      });
      return json({ user });
    } catch (err) {
      return json({ message: errorMessage(err) }, statusFor(err));
    }
  }

  if (path === "/api/auth/sign-in/email" && method === "POST") {
    const body = await readJson<{ email?: string; password?: string }>(req);
    if (!body) return json({ message: "Body JSON inválido" }, 400);
    try {
      const user = await signIn({
        email: body.email ?? "",
        password: body.password ?? "",
      });
      return json({ user });
    } catch (err) {
      return json({ message: errorMessage(err) }, statusFor(err));
    }
  }

  if (path === "/api/auth/sign-out" && method === "POST") {
    signOut();
    return json({ success: true });
  }

  if (path === "/api/auth/update-user" && method === "POST") {
    const body = await readJson<{ name?: string }>(req);
    if (!body) return json({ message: "Body JSON inválido" }, 400);
    try {
      return json({ user: updateUserName(body.name ?? "") });
    } catch (err) {
      return json({ message: errorMessage(err) }, statusFor(err));
    }
  }

  if (path === "/api/auth/get-session" && method === "GET") {
    return json({ user: getSessionUser() });
  }

  // ---------------------------------------------------------------------
  // Catálogo y ejecución de herramientas
  // ---------------------------------------------------------------------
  if (path === "/api/tools" && method === "GET") {
    return json({ tools: listDefinitions() });
  }

  const toolMatch = path.match(/^\/api\/tools\/([^/]+)$/);
  if (toolMatch && method === "POST") {
    const body = await readJson<{ answers?: ToolAnswers }>(req);
    if (!body || typeof body.answers !== "object" || body.answers === null) {
      return json({ error: "Body JSON inválido" }, 400);
    }
    try {
      return json(
        await runToolLocal(decodeURIComponent(toolMatch[1]), body.answers),
      );
    } catch (err) {
      return json({ ok: false, error: errorMessage(err) }, statusFor(err));
    }
  }

  // ---------------------------------------------------------------------
  // Proyectos
  // ---------------------------------------------------------------------
  if (path === "/api/projects" && method === "GET") {
    const user = requireUser();
    const toolSlug = url.searchParams.get("tool") || undefined;
    const rawLimit = Number(url.searchParams.get("limit") ?? "50");
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(Math.trunc(rawLimit), 1), 200)
      : 50;
    return json({ projects: listProjects(user.id, { toolSlug, limit }) });
  }

  const projectMatch = path.match(/^\/api\/projects\/([^/]+)$/);
  if (projectMatch) {
    const user = requireUser();
    const id = decodeURIComponent(projectMatch[1]);

    if (method === "GET") {
      const project = getProject(user.id, id);
      return project
        ? json({ project })
        : json({ error: "Proyecto no encontrado" }, 404);
    }

    if (method === "PATCH") {
      const body = await readJson<{ title?: string }>(req);
      if (!body || typeof body.title !== "string") {
        return json({ error: "Datos inválidos" }, 400);
      }
      const project = renameProject(user.id, id, body.title);
      return project
        ? json({ project })
        : json({ error: "Proyecto no encontrado" }, 404);
    }

    if (method === "DELETE") {
      return deleteProject(user.id, id)
        ? json({ ok: true })
        : json({ error: "Proyecto no encontrado" }, 404);
    }
  }

  // ---------------------------------------------------------------------
  // Asistente
  // ---------------------------------------------------------------------
  if (path === "/api/assistant" && method === "POST") {
    if (!getSessionUser()) return json({ error: "Unauthorized" }, 401);
    const body = await readJson<{
      messages?: { role: "user" | "assistant"; content: string }[];
      url?: string;
      useProjectContext?: boolean;
    }>(req);
    if (!body || !Array.isArray(body.messages) || body.messages.length === 0) {
      return json({ error: "Datos inválidos" }, 400);
    }
    try {
      return json(
        await runAssistantBrowser({
          messages: body.messages,
          url: body.url,
          useProjectContext: body.useProjectContext,
        }),
      );
    } catch (err) {
      return json({ error: errorMessage(err) }, 500);
    }
  }

  if (path === "/api/assistant/save" && method === "POST") {
    const user = requireUser();
    const body = await readJson<{
      content?: string;
      title?: string;
      messages?: { role: string; content: string }[];
    }>(req);
    if (!body || typeof body.content !== "string" || !body.content.trim()) {
      return json({ error: "Datos inválidos" }, 400);
    }
    const project = createProject(user.id, {
      toolSlug: "assistant",
      toolTitle: "Asistente IA",
      title: body.title?.trim() || deriveTitle(body.messages, body.content),
      kind: "text",
      prompt: body.content,
      answers: body.messages ? { messages: body.messages } : null,
    });
    return project
      ? json({ project })
      : json({ error: "No se pudo guardar" }, 500);
  }

  if (path === "/api/assistant/context" && method === "GET") {
    if (!getSessionUser()) return json({ error: "Unauthorized" }, 401);
    const project = getBrowserProjectContext();
    return json({
      project: { files: project.files, chars: project.text.length },
    });
  }

  if (path === "/api/assistant/context" && method === "POST") {
    if (!getSessionUser()) return json({ error: "Unauthorized" }, 401);
    const body = await readJson<{ url?: string }>(req);
    if (!body?.url) return json({ error: "Datos inválidos" }, 400);
    const site = await fetchSiteContextBrowser(body.url);
    if (!site.ok) {
      return json({ error: site.error ?? "No se pudo leer la URL." }, 400);
    }
    return json({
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
  }

  // ---------------------------------------------------------------------
  // CRM
  // ---------------------------------------------------------------------
  const crmMatch = path.match(/^\/api\/crm\/([^/]+)$/);
  if (crmMatch) {
    const user = requireUser();
    const table = decodeURIComponent(crmMatch[1]);
    if (!isCrmTable(table)) {
      return json({ error: `Tabla CRM desconocida: ${table}` }, 404);
    }

    if (method === "GET") return json({ rows: listCrm(user.id, table) });

    const body = await readJson<Record<string, unknown>>(req);
    if (!body) return json({ error: "Body JSON inválido" }, 400);

    try {
      switch (method) {
        case "POST":
          return json({ row: createCrm(user.id, table, body) }, 201);
        case "PATCH":
          return json({ row: updateCrm(user.id, table, body) });
        case "DELETE":
          return json(deleteCrm(user.id, table, body));
        default:
          return json({ error: "Método no permitido" }, 405);
      }
    } catch (err) {
      return json({ error: errorMessage(err) }, 400);
    }
  }

  // ---------------------------------------------------------------------
  // Extras
  // ---------------------------------------------------------------------
  if (path === "/api/health" && method === "GET") {
    const config = getAIConfig();
    const user = getSessionUser();
    return json({
      ok: true,
      service: "suite-vivirdeia",
      mode: "static",
      tools: listDefinitions().length,
      ai: config.provider,
      model: config.model,
      activity: user ? activityCount(user.id) : 0,
      ts: Date.now(),
    });
  }

  if (path === "/api/events/emit" && method === "POST") {
    return json({
      ok: true,
      delivered: 0,
      note: "Modo estático: los eventos se quedan en el navegador.",
    });
  }

  if (path === "/api/integrations/webhook") {
    return json(
      {
        error:
          "Los webhooks de servidor no están disponibles en el build estático.",
      },
      501,
    );
  }

  return json({ error: `Ruta no encontrada: ${path}` }, 404);
}

/** Instala el shim una sola vez. Debe llamarse antes de montar Vue. */
export function installFetchShim(): void {
  if (typeof window === "undefined" || window.__suiteFetchShim) return;
  window.__suiteFetchShim = true;

  const original = window.fetch.bind(window);

  window.fetch = async (input, init) => {
    let request: Request;
    try {
      request =
        input instanceof Request
          ? input
          : new Request(new URL(String(input), location.origin), init);
    } catch {
      return original(input, init);
    }

    const url = new URL(request.url);
    if (!(url.origin === location.origin && url.pathname.startsWith("/api/"))) {
      return original(input, init);
    }

    try {
      return await handleApi(request, url);
    } catch (err) {
      return json({ error: errorMessage(err) }, statusFor(err));
    }
  };
}
