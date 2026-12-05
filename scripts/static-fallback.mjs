/**
 * Post-proceso del build estático.
 *
 * - `200.html`: fallback de SPA para Surge (sirve ese archivo en rutas
 *   desconocidas).
 * - Cloudflare Workers/Pages usan `not_found_handling` (ver `wrangler.jsonc`),
 *   así que NO se genera `_redirects`: Cloudflare rechaza `/* /index.html 200`
 *   por bucle infinito.
 *
 * Ejecutar después de `astro build --config astro.config.static.mjs`.
 */
import { copyFile, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const dist = join(root, "dist-static");
const index = join(dist, "index.html");

if (!existsSync(index)) {
  console.error(
    "[static] no existe dist-static/index.html: ejecuta el build primero.",
  );
  process.exit(1);
}

await copyFile(index, join(dist, "200.html"));

// Si `public/CNAME` existe, Astro ya lo copió. Se informa para Surge.
const cname = join(dist, "CNAME");
if (existsSync(cname)) {
  const domain = (await readFile(cname, "utf8")).trim();
  console.log(`[static] CNAME: ${domain}`);
}

console.log("[static] listo: dist-static/index.html + 200.html");
