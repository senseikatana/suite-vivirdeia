import { env as cfEnv } from "cloudflare:workers";
import { buildServerEnv, type EnvRecord, type ServerEnv } from "./env-shared";

export type { ServerEnv } from "./env-shared";
export { describeAI } from "./env-shared";

/**
 * Entorno del servidor en Cloudflare Workers.
 *
 * Astro v6+ retiró `Astro.locals.runtime.env`; la forma soportada es el
 * binding `env` de `cloudflare:workers`. Vite sustituye este módulo por
 * `env.ts` cuando se compila con el adaptador Node (ver
 * `astro.config.cloudflare.mjs`).
 */
const bindings = cfEnv as unknown as EnvRecord;

export function getEnv(_locals?: App.Locals): ServerEnv {
  return buildServerEnv((name) => bindings[name]);
}
