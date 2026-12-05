# Arquitectura — Mi Suite

Clon funcional de una suite SaaS de herramientas IA. La idea central es simple:
**una máquina de estados (Wizard) + un curador de prompts (backend)**. No hay
magia: cada herramienta es un módulo autocontenido, y un Registry centralizado
la expone sin tocar rutas ni layouts.

## Estructura de carpetas

```text
suite-vivirdeia/
├── shared/                        # Contrato TypeScript PURO (sin runtime)
│   └── types.ts                   #   ToolDefinition, Question, ToolRunResult, AIProvider...
│
├── src/                           # FRONTEND — Astro 7 (estático → Cloudflare Pages)
│   ├── components/
│   │   └── ui/                    #   componentes shadcn-vue (vía CLI)
│   ├── islands/                   #   islas Vue 3 (ToolWizard.vue — siguiente fase)
│   ├── layouts/Layout.astro       #   <ClientRouter /> (View Transitions) + tokens
│   ├── lib/
│   │   ├── utils.ts               #   cn() (clsx + tailwind-merge)
│   │   └── auth-client.ts         #   cliente Better Auth (apunta al Worker)
│   ├── pages/                     #   rutas estáticas (login, dashboard, tools/[slug])
│   ├── styles/global.css          #   Tailwind v4 + tokens shadcn-vue
│   └── env.d.ts                   #   tipos de import.meta.env
│
├── workers/                       # BACKEND — Hono en Cloudflare Workers
│   ├── src/
│   │   ├── index.ts               #   entrypoint: CORS + rutas + auth
│   │   ├── types.ts               #   Bindings (env + secretos)
│   │   ├── shared.ts              #   re-export de shared/types
│   │   ├── db/
│   │   │   ├── client.ts          #   drizzle(neon) — driver HTTP
│   │   │   └── schema.ts          #   tablas auth + dominio (RLS por owner_id)
│   │   ├── auth/index.ts          #   Better Auth (drizzleAdapter pg)
│   │   ├── ai/                    #   CLIENTE DE IA MODULAR
│   │   │   ├── types.ts           #     AIProviderClient, AICompletion...
│   │   │   ├── client.ts          #     factory por AI_PROVIDER
│   │   │   ├── complete-json.ts   #     completeJson<T>() + extractJson fallback
│   │   │   └── providers/         #     openai / groq / anthropic / ollama
│   │   ├── middleware/auth-guard.ts#  resuelve sesión (único punto de verificación)
│   │   ├── lib/crypto.ts          #   HMAC-SHA256 + AES-256-GCM (WebCrypto)
│   │   ├── tools/
│   │   │   ├── types.ts           #   ToolImplementation (metadata + run)
│   │   │   └── registry.ts        #   Registry Open/Closed (aún vacío)
│   │   └── routes/
│   │       ├── health.ts          #   GET /api/health
│   │       └── tools.ts           #   GET /api/tools · POST /api/tools/:slug/run
│   ├── wrangler.jsonc
│   ├── drizzle.config.ts
│   ├── better-auth.config.ts
│   └── .dev.vars.example
└── astro.config.mjs
```

## Flujo de una herramienta

```
[Wizard .vue] --(respuestas)--> POST /api/tools/:slug/run  (cookie de sesión)
                                       │
                              verify session (auth-guard)
                                       │
                              registry.get(slug) → run(ctx, answers)
                                       │
                              construye prompt PROPIO → completeJson<T>(ai, ...)
                                       │
                              <-- ToolRunResult (JSON normalizado) --
```

## Principios clave

1. **Open/Closed en el Registry.** Añadir una herramienta = crear
   `workers/src/tools/<slug>.ts` (metadata + `run()`) y `registry.set(...)`.
   El catálogo se sirve dinámicamente, así que el frontend no cambia.
2. **Prompts en el backend, nunca en el cliente.** `run()` y los prompts viven
   en el Worker; el frontend solo conoce metadata + preguntas (contrato en
   `shared/`).
3. **JSON estricto.** `completeJson<T>()` fuerza salida JSON, extrae con
   `extractJson()` (fallback tolerante) y reintenta con feedback correctivo.
4. **Seguridad.** Sesión verificada en cada ruta protegida; `owner_id` siempre
   sale de la sesión (nunca del body); webhooks con HMAC-SHA256 y secretos
   cifrados con AES-256-GCM.

## Seguridad y ética

- Nombre genérico "Mi Suite". Sin marcas ni logos ajenos.
- Prompts propios orientados a resultados técnicos (schemas, RLS, seguridad).
- Autenticación obligatoria en rutas protegidas (verificado en el Worker).
- RLS: propiedad por `owner_id → user.id`; RLS nativo de Postgres como hardening
  opcional documentado en `workers/src/db/schema.ts`.

---

## Setup

### 0. Requisitos

- Bun (>= 1.x), Node >= 22.
- Cuenta de Cloudflare (para Workers/Pages) y de Neon (base de datos).

### 1. Frontend (raíz)

```sh
bun install
bunx astro add vue            # integra @astrojs/vue
bun add better-auth
bunx shadcn-vue@latest init   # shadcn-vue (Tailwind v4, neutral) — opcional para tokens exactos
cp .env.example .env          # PUBLIC_API_URL=http://localhost:8787
```

### 2. Backend (`workers/`)

```sh
cd workers
bun install
bun add hono better-auth drizzle-orm @neondatabase/serverless
bun add -d wrangler @cloudflare/workers-types drizzle-kit typescript dotenv

cp .dev.vars.example .dev.vars   # rellena DATABASE_URL, BETTER_AUTH_SECRET, claves IA
cp .env.example .env             # para las CLI (drizzle-kit, better-auth)

bun run cf-typegen               # genera worker-configuration.d.ts
bun run auth:generate            # (re)genera tablas auth en schema.ts
bun run db:push                  # o db:generate + db:migrate
bun run dev                      # Worker en http://localhost:8787
```

### 3. Despliegue

```sh
# Frontend → Cloudflare Pages (directorio de salida: dist/)
bun run build

# Backend → Cloudflare Workers
cd workers
wrangler secret put BETTER_AUTH_SECRET
wrangler secret put DATABASE_URL
wrangler secret put OPENAI_API_KEY   # y el resto de claves IA que uses
bun run deploy
```

> En producción, fija `APP_ORIGIN` al dominio de Pages y `BETTER_AUTH_URL` a la
> URL del Worker.
