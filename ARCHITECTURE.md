# Arquitectura — Mi Suite

Suite de herramientas de IA con una idea central: **una máquina de estados
(Wizard) + un curador de prompts**. Cada herramienta es un módulo autocontenido
y un Registry centralizado la expone sin tocar rutas ni layouts.

## Despliegue

Una sola app **Astro SSR** desplegada en **Cloudflare Workers**
(`https://suite.senseikatana.com`). No hay frontend estático ni Worker de
backend separado: las páginas Astro y los endpoints Hono (`src/pages/api/`)
corren en el mismo Worker.

- Local: adaptador Node (`astro.config.mjs`) → `http://localhost:4321`.
- Producción: adaptador Cloudflare (`astro.config.cloudflare.mjs`) → Worker.

## Estructura de carpetas

```text
suite-vivirdeia/
├── shared/types.ts          # Contrato TypeScript PURO (sin runtime)
│
├── src/                     # App Astro SSR (páginas + APIs)
│   ├── components/          #   componentes Astro/Vue (shadcn-vue)
│   ├── islands/             #   islas Vue 3
│   ├── layouts/             #   layouts privado / público
│   ├── lib/
│   │   ├── server/          #   lógica servidor (db, auth, IA, soporte)
│   │   └── integrations/    #   webhooks (HMAC)
│   ├── pages/               #   rutas + src/pages/api/** (Hono)
│   ├── i18n/locales/        #   es / ca / en / fr
│   ├── middleware.ts        #   sesión, i18n, cabeceras de seguridad
│   └── styles/global.css    #   Tailwind v4 + tokens
│
├── workers/                 # MOTOR backend compartido (sin package propio)
│   ├── src/
│   │   ├── types.ts         #   tipos de runtime/entorno
│   │   ├── db/              #   esquema Drizzle + cliente Neon
│   │   ├── auth/            #   Better Auth
│   │   └── lib/
│   │       ├── ai/          #   cliente de IA modular + proveedores
│   │       ├── tools/       #   registry + definiciones de herramientas
│   │       ├── assistant/   #   prompts del asistente
│   │       ├── context/     #   extracción de contexto de una URL
│   │       ├── knowledge/   #   utilidades de RAG
│   │       └── crypto.ts    #   HMAC-SHA256 + AES-256-GCM (WebCrypto)
│   ├── test/                #   tests (bun test)
│   ├── drizzle/             #   migraciones (ignoradas por git)
│   ├── drizzle.config.ts
│   └── better-auth.config.ts
│
├── astro.config.mjs             # SSR local (Node)
├── astro.config.cloudflare.mjs  # SSR producción (Workers)
└── wrangler.ssr.jsonc           # config del Worker desplegado
```

`workers/` **no** es un Worker independiente: es el motor backend que la app
importa mediante el alias `@workers/*`. Comparte el `node_modules` y el `.env`
de la raíz; no tiene `package.json`, `node_modules` ni lockfile propios.

## Flujo de una herramienta

```text
[Wizard .vue] --(respuestas)--> POST /api/tools/:slug  (cookie de sesión)
                                     │
                            verify session (middleware)
                                     │
                            registry.get(slug) → run(ctx, answers)
                                     │
                            prompt PROPIO → completeJson<T>(ai, ...)
                                     │
                            <-- ToolRunResult (JSON normalizado) --
```

## Principios clave

1. **Open/Closed en el Registry.** Añadir una herramienta = crear
   `workers/src/lib/tools/definitions/<slug>.ts` (metadata + `run()`) y
   registrarla en `definitions/index.ts`. El catálogo se sirve dinámicamente;
   el frontend no cambia.
2. **Prompts en el backend, nunca en el cliente.** `run()` y los prompts viven
   en el motor backend; el frontend solo conoce metadata + preguntas.
3. **JSON estricto.** `completeJson<T>()` fuerza salida JSON, extrae con
   `extractJson()` (fallback tolerante) y reintenta con feedback correctivo.
4. **Seguridad.** Sesión verificada en cada ruta protegida; `owner_id` siempre
   sale de la sesión (nunca del body); webhooks con HMAC-SHA256 y secretos
   cifrados con AES-256-GCM.
5. **i18n real.** es/ca/en/fr con español sin prefijo; los JSON se comparten con
   las islas para no duplicar bundle.

## Seguridad y ética

- Nombre genérico "Mi Suite". Sin marcas ni logos ajenos.
- Prompts propios orientados a resultados técnicos (schemas, RLS, seguridad).
- Autenticación obligatoria en rutas protegidas.
- Propiedad por `owner_id → user.id`; RLS nativo de Postgres como hardening
  opcional.

---

## Setup

Todo se ejecuta **desde la raíz**.

```sh
bun install
cp .env.example .env    # rellena DATABASE_URL, BETTER_AUTH_SECRET, SECRETS_KEY e IA
bun run db:migrate      # aplica migraciones a Neon
bun run dev             # http://localhost:4321
```

## Despliegue

```sh
# Secretos del Worker (se configuran una vez, fuera del bundle)
bunx wrangler secret put DATABASE_URL        --name suite-vivirdeia
bunx wrangler secret put BETTER_AUTH_SECRET  --name suite-vivirdeia
bunx wrangler secret put SECRETS_KEY         --name suite-vivirdeia
bunx wrangler secret put RADIUM_API_KEY      --name suite-vivirdeia
# …resto de variables (ver wiki/03-variables-de-entorno.md)

# Build + deploy
bun run deploy
```

> En producción, `APP_ORIGIN` y `BETTER_AUTH_URL` apuntan a
> `https://suite.senseikatana.com`. Los secretos no se declaran en
> `wrangler.ssr.jsonc` ni se incrustan en el bundle.
