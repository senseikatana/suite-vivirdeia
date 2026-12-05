import { desc, eq, sql } from "drizzle-orm";
import { activityLog } from "@workers/db/schema";
import { getDb } from "@/Platform/Database/Db";
import type { ServerEnv } from "@/Platform/Env/Env";
import type { Tool, ToolResult } from "@/Features/Tools";

export interface ActivityItem {
  id: string;
  toolSlug: string;
  toolTitle: string;
  summary: string | null;
  createdAt: Date;
}

/** Resumen legible de un resultado para el activity_log. */
function buildSummary(result: ToolResult): string {
  if (typeof result.score === "number") {
    return `Puntuación ${result.score}/100`;
  }
  if (typeof result.prompt === "string" && result.prompt.trim()) {
    return result.prompt.trim().slice(0, 180);
  }
  if (typeof result.text === "string" && result.text.trim()) {
    return result.text.trim().slice(0, 180);
  }
  if (result.data !== undefined) {
    try {
      return JSON.stringify(result.data).slice(0, 180);
    } catch {
      return "Resultado generado";
    }
  }
  return "Ejecución completada";
}

/**
 * Registra una ejecución de herramienta. Un fallo de logging NUNCA debe tirar
 * la respuesta al usuario: se captura y se registra en consola.
 */
export async function logToolRun(
  env: ServerEnv,
  userId: string,
  tool: Pick<Tool, "slug" | "title">,
  result: ToolResult,
): Promise<void> {
  if (!env.DATABASE_URL) return;

  try {
    const db = getDb(env);
    await db.insert(activityLog).values({
      ownerId: userId,
      toolSlug: tool.slug,
      toolTitle: tool.title,
      summary: buildSummary(result),
    });
  } catch (err) {
    console.error("[activity] no se pudo registrar la ejecución", err);
  }
}

/** Lista la actividad del usuario con paginación. */
export async function listActivity(
  env: ServerEnv,
  ownerId: string,
  options: { limit?: number; offset?: number } = {},
): Promise<{ items: ActivityItem[]; total: number }> {
  if (!env.DATABASE_URL) return { items: [], total: 0 };
  const { limit = 20, offset = 0 } = options;

  try {
    const db = getDb(env);
    const [items, count] = await Promise.all([
      db
        .select()
        .from(activityLog)
        .where(eq(activityLog.ownerId, ownerId))
        .orderBy(desc(activityLog.createdAt))
        .limit(limit)
        .offset(offset),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(activityLog)
        .where(eq(activityLog.ownerId, ownerId)),
    ]);
    return { items, total: count[0]?.n ?? 0 };
  } catch (err) {
    console.error("[activity] no se pudo listar", err);
    return { items: [], total: 0 };
  }
}
