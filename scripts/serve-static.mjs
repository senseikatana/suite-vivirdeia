/**
 * Servidor estático mínimo para probar el build en local.
 *
 * - Sirve `dist-static/`.
 * - Fallback a `index.html` para rutas de la SPA.
 *
 * Uso: `node scripts/serve-static.mjs` → http://localhost:4322
 */
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

const root = join(process.cwd(), "dist-static");
const port = Number(process.env.PORT ?? 4322);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
};

function resolveFile(pathname) {
  const clean = normalize(decodeURIComponent(pathname)).replace(
    /^(\.\.[/\\])+/,
    "",
  );
  const direct = join(root, clean);
  if (existsSync(direct) && statSync(direct).isFile()) return direct;
  const index = join(direct, "index.html");
  if (existsSync(index)) return index;
  return join(root, "index.html");
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${port}`);
  const file = resolveFile(url.pathname);
  const ext = extname(file);

  res.statusCode = 200;
  res.setHeader("content-type", TYPES[ext] ?? "application/octet-stream");
  res.setHeader("cache-control", "no-cache");
  createReadStream(file).pipe(res);
});

server.listen(port, () => {
  console.log(`[static] http://localhost:${port} (dist-static)`);
});
