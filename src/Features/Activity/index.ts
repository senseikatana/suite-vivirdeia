import type { ServerEnv } from "@/Platform/Env/Env";
import { listActivity, logToolRun, type ActivityItem } from "./ActivityService";

export type { ActivityItem } from "./ActivityService";

/** Facade singleton de `Activity`. */
export class ActivityFacade {
  static readonly instance = new ActivityFacade();

  log = (...args: Parameters<typeof logToolRun>) => logToolRun(...args);

  list = (
    env: ServerEnv,
    ownerId: string,
    options?: { limit?: number; offset?: number },
  ): Promise<{ items: ActivityItem[]; total: number }> =>
    listActivity(env, ownerId, options);
}

export const activity = ActivityFacade.instance;
