import type { ServerEnv } from "@/Platform/Env/Env";
import {
  getDashboardStats,
  getRecentActivity,
  type DashboardStats,
  type RecentActivity,
} from "./DashboardService";

export type { DashboardStats, RecentActivity } from "./DashboardService";

/** Facade singleton de `Dashboard`. */
export class DashboardFacade {
  static readonly instance = new DashboardFacade();

  stats = (env: ServerEnv, userId?: string): Promise<DashboardStats> =>
    getDashboardStats(env, userId);

  recentActivity = (
    env: ServerEnv,
    userId?: string,
    limit?: number,
  ): Promise<RecentActivity[]> => getRecentActivity(env, userId, limit);
}

export const dashboard = DashboardFacade.instance;
