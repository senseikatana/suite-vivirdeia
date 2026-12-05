import server from "@astrojs/cloudflare/entrypoints/server";

/**
 * Entrypoint real del Worker en producción.
 *
 * El adaptador de Astro genera un `fetch` que sirve la app SSR. Aquí lo
 * reexportamos junto a la clase del Durable Object: `wrangler` exige que la
 * clase declarada en `durable_objects` sea un export del módulo principal.
 *
 * `wrangler.ssr.jsonc` apunta `main` a este archivo; el resto del build sigue
 * siendo el de `@astrojs/cloudflare/entrypoints/server`.
 */
export { TelegramAgent } from "./Features/Support/Adapters/Telegram/Agent";

export default server;
