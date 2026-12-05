import { buildServerEnv, type EnvRecord, type ServerEnv } from "./env-shared";

export type { ServerEnv } from "./env-shared";
export { describeAI } from "./env-shared";

/**
 * Entorno del servidor en desarrollo local (adaptador Node).
 *
 * Bun carga `.env` en `process.env` al ejecutar `bun run dev` / `bun run
 * build`; no se usa `import.meta.env` para no incrustar secretos en el bundle
 * de producción (Cloudflare usa `env.cloudflare.ts` vía alias de Vite).
 */
function nodeEnv(): EnvRecord {
  try {
    return typeof process !== "undefined" && process.env ? process.env : {};
  } catch {
    return {};
  }
}

export function getEnv(_locals?: App.Locals): ServerEnv {
  const node = nodeEnv();
  return buildServerEnv((name) => node[name]);
}
