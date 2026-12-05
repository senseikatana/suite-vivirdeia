import { createAuth } from "@workers/auth";
import type { ServerEnv } from "@/Platform/Env/Env";

/**
 * Instancia de Better Auth para el runtime SSR.
 *
 * `createAuth` cachea por `BETTER_AUTH_SECRET`, así que llamarla en cada
 * request es barato y seguro en Workers/Node.
 */
export function getAuth(env: ServerEnv) {
  return createAuth(env);
}
