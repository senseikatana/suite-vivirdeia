import type { ToolEnv } from "./lib/types";

/**
 * Bindings del runtime: variables de entorno + secretos.
 *
 * `ToolEnv` (en `lib/types.ts`) declara las variables del cliente de IA
 * (OPENAI_API_KEY, GROQ_*, ...) como opcionales; aquí se convierten en
 * obligatorias según la configuración de despliegue.
 *
 * Lo usa el motor compartido (`src/auth`, `src/lib/*`). La app Astro le pasa
 * `ServerEnv`, que es estructuralmente compatible.
 */
export interface Bindings extends ToolEnv {
  /** Cadena de conexión POOLED de Neon (driver HTTP). */
  DATABASE_URL: string;

  // --- Better Auth ---
  BETTER_AUTH_SECRET: string;
  /** URL pública de este Worker (p. ej. https://mi-suite-api.workers.dev). */
  BETTER_AUTH_URL: string;
  /** Origen del frontend (Pages) para CORS + trustedOrigins. */
  APP_ORIGIN: string;

  /**
   * Origen público de producción. Se acepta además de `APP_ORIGIN` para
   * permitir el dominio propio (p. ej. https://suite.senseikatana.com).
   */
  APP_ORIGIN_REMOTE?: string;
}
