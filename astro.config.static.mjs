// @ts-check
import { defineConfig } from "astro/config";
import vue from "@astrojs/vue";

/**
 * Build 100% estático (Surge, Netlify, Pages…).
 *
 * - `srcDir: "./static-src"` aísla la SPA del proyecto SSR original.
 * - `outDir: "./dist-static"` evita mezclarse con el `dist/` del adaptador Node.
 * - Sin adaptador y `output: "static"`: no hay endpoints de servidor. La app
 *   usa un shim de `fetch` sobre `localStorage` (ver `static-src/lib/api-shim.ts`).
 *
 * Uso: `bun run build:static` → `bun run deploy`.
 */
export default defineConfig({
  srcDir: "./static-src",
  outDir: "./dist-static",
  output: "static",
  integrations: [vue()],
  vite: {
    resolve: {
      tsconfigPaths: true,
    },
  },
});
