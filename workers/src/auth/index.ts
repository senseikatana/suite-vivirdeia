import { betterAuth, type BetterAuthOptions } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createDb } from "../db/client";
import * as schema from "../db/schema";
import type { Bindings } from "../types";

/**
 * Opciones comunes de la instancia. Se declara con `appName` y `baseURL`
 * obligatorios (BetterAuthOptions los declara opcionales, pero aquí siempre
 * existen en runtime y así el tipo de la instancia queda cerrado y asignable).
 */
export interface SuiteAuthOptions extends BetterAuthOptions {
  appName: string;
  baseURL: string;
}

export type SuiteAuth = ReturnType<typeof createSuiteAuth>;

/**
 * Instancias cacheadas por secreto. En Workers el `env` es estable por isolate,
 * así que evitamos reconstruir Better Auth (y el pool de conexiones) en cada
 * request.
 */
const cache = new Map<string, SuiteAuth>();

function createSuiteAuth(env: Bindings) {
  const db = createDb(env.DATABASE_URL);
  return betterAuth({
    appName: "Mi Suite",
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    // Orígenes del frontend (local y dominio de producción).
    trustedOrigins: [env.APP_ORIGIN, env.APP_ORIGIN_REMOTE].filter(
      (origin): origin is string => Boolean(origin),
    ),
    emailAndPassword: {
      enabled: true,
      // Ajusta a tu dominio real en producción.
      // requireEmailVerification: true,
    },
  } satisfies SuiteAuthOptions);
}

export function createAuth(env: Bindings): SuiteAuth {
  const cached = cache.get(env.BETTER_AUTH_SECRET);
  if (cached) return cached;

  const auth = createSuiteAuth(env);
  cache.set(env.BETTER_AUTH_SECRET, auth);
  return auth;
}
