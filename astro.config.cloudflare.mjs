// @ts-check
import { fileURLToPath } from "node:url";
import { defineConfig } from "astro/config";
import vue from "@astrojs/vue";
import cloudflare from "@astrojs/cloudflare";

/**
 * Build de producción para Cloudflare Workers (SSR real).
 *
 * El desarrollo local usa `astro.config.mjs` con el adaptador Node y Ollama.
 * Este archivo solo se usa en `bun run deploy:ssr`; compila la misma app con
 * el adaptador de Cloudflare y la despliega con `wrangler deploy`.
 */
export default defineConfig({
  output: "server",
  // El enrutado de idiomas es manual: el middleware reescribe `/en/...` a la
  // ruta interna sin prefijo y fija `locals.locale`. Astro no redirige nada.
  i18n: {
    defaultLocale: "es",
    locales: ["es", "ca", "en", "fr"],
    routing: "manual",
  },
  adapter: cloudflare({
    // Sin sesiones de Astro (Better Auth gestiona la suya).
    // Sin binding de imágenes: la app no transforma imágenes.
    imageService: "passthrough",
    configPath: "./wrangler.ssr.jsonc",
  }),
  session: false,
  integrations: [vue()],
  outDir: "./dist-worker",
  vite: {
    // No cargues `.env` en el build de producción: los secretos llegan como
    // bindings/secretos del Worker en runtime y no deben quedar incrustados
    // en el bundle desplegado.
    envDir: "./env-empty",
    resolve: {
      // En Workers el entorno se lee de `cloudflare:workers` (Astro v6+
      // eliminó `locals.runtime.env`). En Node se mantiene `env.ts`.
      alias: [
        {
          find: /^@\/Platform\/Env\/Env$/,
          replacement: fileURLToPath(
            new URL("./src/Platform/Env/EnvCloudflare.ts", import.meta.url),
          ),
        },
        {
          // En Workers el webhook despacha al Durable Object; en Node
          // (`astro.config.mjs`) se usa el módulo por defecto, que procesa en
          // línea. El contrato es el mismo.
          find: /^@\/Features\/Support\/Adapters\/Telegram\/Dispatch$/,
          replacement: fileURLToPath(
            new URL(
              "./src/Features/Support/Adapters/Telegram/DispatchCloudflare.ts",
              import.meta.url,
            ),
          ),
        },
      ],
      tsconfigPaths: true,
    },
  },
});
