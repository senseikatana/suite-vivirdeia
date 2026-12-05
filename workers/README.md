# Backend — Hono en Cloudflare Workers

Worker de backend: autenticación (Better Auth), base de datos (Neon/Drizzle) e
IA (cliente modular). El frontend Astro lo consume vía HTTP.

## Rutas

| Método   | Ruta                   | Protegida | Descripción                          |
| :------- | :--------------------- | :-------- | :----------------------------------- |
| GET      | `/api/health`          | no        | health check                         |
| GET/POST | `/api/auth/*`          | —         | Better Auth (session, sign-in/up...) |
| GET      | `/api/tools`           | no        | catálogo (metadata + preguntas)      |
| POST     | `/api/tools/:slug/run` | **sí**    | ejecuta una herramienta              |

## Setup (desde `workers/`)

```sh
bun install
bun add hono better-auth drizzle-orm @neondatabase/serverless
bun add -d wrangler @cloudflare/workers-types drizzle-kit typescript dotenv

cp .dev.vars.example .dev.vars
cp .env.example .env
bun run cf-typegen
bun run auth:generate
bun run db:push
bun run dev
```

## Notas de implementación

- **Driver HTTP de Neon** (`drizzle-orm/neon-http`): funciona en Workers sin
  sockets TCP. Para transacciones interactivas se migraría a Hyperdrive/`pg`.
- **Better Auth** se instancia por env y se cachea por secreto (ver
  `src/auth/index.ts`). El adaptador se importa de `better-auth/adapters/drizzle`
  (si tu versión usa `@better-auth/drizzle-adapter`, ajusta el import).
- **`completeJson<T>()`** garantiza salida JSON con extracción tolerante y
  reintento correctivo. Úsalo en cada `run()` de herramienta.
