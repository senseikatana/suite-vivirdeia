import { and, desc, eq, sql } from "drizzle-orm";
import { project } from "@workers/db/schema";
import type { ToolAnswers } from "@shared/types";
import { getDb } from "@/Platform/Database/Db";
import type { ServerEnv } from "@/Platform/Env/Env";
import type { Tool, ToolResult } from "@/Features/Tools";

export interface ProjectView {
  id: string;
  toolSlug: string;
  toolTitle: string;
  title: string;
  kind: string;
  prompt: string | null;
  resultJson: unknown;
  resultMd: string | null;
  score: number | null;
  answers: unknown;
  createdAt: string;
  updatedAt: string;
}

interface ProjectRow {
  id: string;
  toolSlug: string;
  toolTitle: string;
  title: string;
  kind: string;
  prompt: string | null;
  resultJson: unknown;
  resultMd: string | null;
  score: number | null;
  answers: unknown;
  createdAt: Date;
  updatedAt: Date;
}

function toView(row: ProjectRow): ProjectView {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function asText(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.filter(Boolean).join(", ");
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return "";
}

/** Campos con mayor valor descriptivo, por orden de preferencia. */
const TITLE_KEYS = [
  "idea",
  "descripcion",
  "producto",
  "nombre",
  "cliente",
  "objetivo",
  "problema",
  "brief",
];

/** Construye un título legible a partir de las respuestas del wizard. */
export function buildProjectTitle(
  answers: ToolAnswers,
  fallback: string,
): string {
  const candidates = [
    ...TITLE_KEYS.map((key) => answers[key]),
    ...Object.values(answers),
  ];

  for (const candidate of candidates) {
    const text = asText(candidate).replace(/\s+/g, " ").trim();
    if (text.length >= 3) {
      return text.length > 100 ? `${text.slice(0, 97)}…` : text;
    }
  }
  return fallback;
}

export interface SaveProjectInput {
  tool: Pick<Tool, "slug" | "title">;
  answers: ToolAnswers;
  result: ToolResult;
}

/**
 * Guarda una ejecución como proyecto reutilizable. Best-effort: un fallo de
 * persistencia no debe romper la respuesta al usuario.
 */
export async function saveProject(
  env: ServerEnv,
  ownerId: string,
  { tool, answers, result }: SaveProjectInput,
): Promise<ProjectView | null> {
  if (!env.DATABASE_URL) return null;

  const hasPrompt =
    typeof result.prompt === "string" && result.prompt.trim().length > 0;
  const hasData = result.data !== undefined;
  const hasText =
    typeof result.text === "string" && result.text.trim().length > 0;

  if (!hasPrompt && !hasData && !hasText && typeof result.score !== "number") {
    return null;
  }

  const kind = hasPrompt
    ? "prompt"
    : hasData
      ? "json"
      : hasText
        ? "text"
        : "score";

  try {
    const db = getDb(env);
    const [row] = await db
      .insert(project)
      .values({
        ownerId,
        toolSlug: tool.slug,
        toolTitle: tool.title,
        title: buildProjectTitle(answers, tool.title),
        kind,
        prompt: hasPrompt ? result.prompt!.trim() : null,
        resultJson: hasData ? result.data : null,
        resultMd: result.markdown?.trim() || null,
        score: typeof result.score === "number" ? result.score : null,
        answers,
      })
      .returning();

    return toView(row as unknown as ProjectRow);
  } catch (err) {
    console.error("[projects] no se pudo guardar el proyecto", err);
    return null;
  }
}

export interface CreateProjectInput {
  toolSlug: string;
  toolTitle: string;
  title: string;
  kind?: string;
  prompt?: string | null;
  resultJson?: unknown;
  resultMd?: string | null;
  score?: number | null;
  answers?: unknown;
}

/** Crea un proyecto desde código (p. ej. una respuesta del asistente). */
export async function createProject(
  env: ServerEnv,
  ownerId: string,
  input: CreateProjectInput,
): Promise<ProjectView | null> {
  if (!env.DATABASE_URL) return null;

  const title = input.title.replace(/\s+/g, " ").trim().slice(0, 120);
  if (!title) return null;

  try {
    const db = getDb(env);
    const [row] = await db
      .insert(project)
      .values({
        ownerId,
        toolSlug: input.toolSlug,
        toolTitle: input.toolTitle,
        title,
        kind: input.kind ?? "text",
        prompt: input.prompt?.trim() || null,
        resultJson: input.resultJson ?? null,
        resultMd: input.resultMd?.trim() || null,
        score: typeof input.score === "number" ? input.score : null,
        answers: input.answers ?? null,
      })
      .returning();

    return toView(row as unknown as ProjectRow);
  } catch (err) {
    console.error("[projects] no se pudo crear", err);
    return null;
  }
}

export async function countProjects(
  env: ServerEnv,
  ownerId: string,
): Promise<number> {
  if (!env.DATABASE_URL) return 0;
  try {
    const db = getDb(env);
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(project)
      .where(eq(project.ownerId, ownerId));
    return row?.n ?? 0;
  } catch {
    return 0;
  }
}

export async function listProjects(
  env: ServerEnv,
  ownerId: string,
  options: { toolSlug?: string; limit?: number; offset?: number } = {},
): Promise<ProjectView[]> {
  if (!env.DATABASE_URL) return [];
  const { toolSlug, limit = 50, offset = 0 } = options;

  try {
    const db = getDb(env);
    const where = toolSlug
      ? and(eq(project.ownerId, ownerId), eq(project.toolSlug, toolSlug))
      : eq(project.ownerId, ownerId);

    const rows = await db
      .select()
      .from(project)
      .where(where)
      .orderBy(desc(project.createdAt))
      .limit(limit)
      .offset(offset);

    return rows.map((row) => toView(row as unknown as ProjectRow));
  } catch (err) {
    console.error("[projects] no se pudo listar", err);
    return [];
  }
}

export async function getProject(
  env: ServerEnv,
  ownerId: string,
  id: string,
): Promise<ProjectView | null> {
  if (!env.DATABASE_URL) return null;
  try {
    const db = getDb(env);
    const [row] = await db
      .select()
      .from(project)
      .where(and(eq(project.id, id), eq(project.ownerId, ownerId)))
      .limit(1);
    return row ? toView(row as unknown as ProjectRow) : null;
  } catch (err) {
    console.error("[projects] no se pudo leer", err);
    return null;
  }
}

export async function renameProject(
  env: ServerEnv,
  ownerId: string,
  id: string,
  title: string,
): Promise<ProjectView | null> {
  if (!env.DATABASE_URL) return null;
  const clean = title.replace(/\s+/g, " ").trim().slice(0, 120);
  if (!clean) return null;

  try {
    const db = getDb(env);
    const [row] = await db
      .update(project)
      .set({ title: clean })
      .where(and(eq(project.id, id), eq(project.ownerId, ownerId)))
      .returning();
    return row ? toView(row as unknown as ProjectRow) : null;
  } catch (err) {
    console.error("[projects] no se pudo renombrar", err);
    return null;
  }
}

export async function deleteProject(
  env: ServerEnv,
  ownerId: string,
  id: string,
): Promise<boolean> {
  if (!env.DATABASE_URL) return false;
  try {
    const db = getDb(env);
    const [row] = await db
      .delete(project)
      .where(and(eq(project.id, id), eq(project.ownerId, ownerId)))
      .returning({ id: project.id });
    return Boolean(row);
  } catch (err) {
    console.error("[projects] no se pudo borrar", err);
    return false;
  }
}
