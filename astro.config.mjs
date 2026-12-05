// @ts-check
import { defineConfig } from "astro/config";
import vue from "@astrojs/vue";
import node from "@astrojs/node";

// https://astro.build/config
//
// La suite se ejecuta como aplicación SSR (Astro Islands + endpoints Hono).
// - `output: "server"`: necesitamos API routes reales (`/api/tools/[slug]`,
//   `/api/crm/[table]`, webhooks...) y middleware de sesión.
// - Adapter Node para localhost. Para desplegar en Cloudflare Workers basta
//   cambiar a `@astrojs/cloudflare`; las rutas Hono son portables.
export default defineConfig({
  output: "server",
  adapter: node({ mode: "standalone" }),
  integrations: [vue()],
  vite: {
    resolve: {
      tsconfigPaths: true,
    },
  },
});
