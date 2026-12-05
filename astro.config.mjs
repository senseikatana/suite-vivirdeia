// @ts-check
import { defineConfig } from "astro/config";
import vue from "@astrojs/vue";

// https://astro.build/config
//
// Frontend desplegado como SITIO ESTÁTICO en Cloudflare Pages.
// El backend (lógica de IA, auth, DB) vive en `workers/` (Hono).
// Por eso NO usamos el adaptador `@astrojs/cloudflare` aquí: el frontend es
// solo presentación + islands; toda la lógica protegida va al Worker.
export default defineConfig({
  output: "static",
  integrations: [vue()],
  // Vite 7+ resuelve `paths` de tsconfig nativamente (sin plugin externo).
  vite: {
    resolve: {
      tsconfigPaths: true,
    },
  },
});
