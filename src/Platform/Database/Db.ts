import { createDb } from "@workers/db/client";
import type { ServerEnv } from "@/Platform/Env/Env";

/** Cliente Drizzle sobre el driver HTTP de Neon. */
export function getDb(env: ServerEnv) {
  return createDb(env.DATABASE_URL);
}
