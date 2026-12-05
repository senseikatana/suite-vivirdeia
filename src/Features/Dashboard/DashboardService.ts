import { desc, eq, sql } from "drizzle-orm";
import {
  activityLog,
  campaign,
  client,
  contact,
  project,
} from "@workers/db/schema";
import { getDb } from "@/Platform/Database/Db";
import type { ServerEnv } from "@/Platform/Env/Env";
import { toolCount } from "@/Features/Tools";

export interface DashboardStats {
  tools: number;
  clients: number;
  contacts: number;
  campaigns: number;
  projects: number;
  runs: number;
}

const ZERO: DashboardStats = {
  tools: 0,
  clients: 0,
  contacts: 0,
  campaigns: 0,
  projects: 0,
  runs: 0,
};

/**
 * Contadores del dashboard. Si la DB no está disponible o no hay sesión,
 * devuelve ceros en vez de romper el render (degradación elegante).
 */
export async function getDashboardStats(
  env: ServerEnv,
  userId?: string,
): Promise<DashboardStats> {
  const stats: DashboardStats = { ...ZERO, tools: toolCount() };
  if (!env.DATABASE_URL || !userId) return stats;

  try {
    const db = getDb(env);
    const [clients, contacts, campaigns, projects, runs] = await Promise.all([
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(client)
        .where(eq(client.ownerId, userId)),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(contact)
        .where(eq(contact.ownerId, userId)),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(campaign)
        .where(eq(campaign.ownerId, userId)),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(project)
        .where(eq(project.ownerId, userId)),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(activityLog)
        .where(eq(activityLog.ownerId, userId)),
    ]);

    return {
      ...stats,
      clients: clients[0]?.n ?? 0,
      contacts: contacts[0]?.n ?? 0,
      campaigns: campaigns[0]?.n ?? 0,
      projects: projects[0]?.n ?? 0,
      runs: runs[0]?.n ?? 0,
    };
  } catch (err) {
    console.error("[stats] no se pudieron leer los contadores", err);
    return stats;
  }
}

export interface RecentActivity {
  id: string;
  toolSlug: string;
  toolTitle: string;
  summary: string | null;
  createdAt: string;
}

/** Últimas ejecuciones del usuario para el panel "Últimas ejecuciones". */
export async function getRecentActivity(
  env: ServerEnv,
  userId?: string,
  limit = 6,
): Promise<RecentActivity[]> {
  if (!env.DATABASE_URL || !userId) return [];

  try {
    const db = getDb(env);
    const rows = await db
      .select({
        id: activityLog.id,
        toolSlug: activityLog.toolSlug,
        toolTitle: activityLog.toolTitle,
        summary: activityLog.summary,
        createdAt: activityLog.createdAt,
      })
      .from(activityLog)
      .where(eq(activityLog.ownerId, userId))
      .orderBy(desc(activityLog.createdAt))
      .limit(limit);

    return rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
    }));
  } catch (err) {
    console.error("[stats] no se pudo leer la actividad", err);
    return [];
  }
}
