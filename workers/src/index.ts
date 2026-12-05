import { Hono } from "hono";
import { cors } from "hono/cors";
import { createAuth } from "./auth";
import { health } from "./routes/health";
import { tools } from "./routes/tools";
import type { Bindings } from "./types";
// Registra el catálogo de herramientas (efecto secundario, una sola vez).
import "./lib/tools/definitions";

const app = new Hono<{ Bindings: Bindings }>();

// CORS restringido al origen del frontend (Pages). Cookies de sesión incluidas.
app.use(
  "*",
  cors({
    origin: (origin, c) =>
      origin === c.env.APP_ORIGIN || origin === c.env.APP_ORIGIN_REMOTE
        ? origin
        : null,
    credentials: true,
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    maxAge: 86400,
  }),
);

// Health check (sin auth).
app.route("/", health);

// Better Auth: posee las sesiones y la conexión a Neon.
app.on(["GET", "POST"], "/api/auth/*", (c) =>
  createAuth(c.env).handler(c.req.raw),
);

// Herramientas: catálogo público + ejecución protegida por sesión.
app.route("/", tools);

export default app;
