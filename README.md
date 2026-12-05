# Mi Suite

Clon funcional (legítimo, para uso personal y demostración técnica) de una suite
SaaS de herramientas de IA para agencias. Stack propio, arquitectura limpia, sin
marcas ni prompts propietarios de terceros.

- **Frontend:** Astro 7 SSR (`@astrojs/node` en local, `@astrojs/cloudflare` en producción) + View Transitions (`ClientRouter`) + islas Vue 3 + shadcn-vue / Tailwind v4.
- **Backend:** Cloudflare Workers + Hono. Auth (Better Auth), IA y base de datos.
- **Base de datos:** Neon (Postgres serverless) vía Drizzle + driver HTTP.
- **IA:** cliente modular (OpenAI / Groq / Anthropic / Ollama) por `AI_PROVIDER`.

Ver [`ARCHITECTURE.md`](./ARCHITECTURE.md) para el diseño completo y la guía de setup.

## Estructura rápida

```text
.
├── src/          # Frontend Astro (islas, layouts, páginas)
├── workers/      # Backend Hono (auth, IA, DB, registry de herramientas)
└── shared/       # Contrato TypeScript compartido (sin runtime)
```

## Asistente y proyectos

- **`/assistant`**: chat con la IA del proyecto. Acepta una idea breve (propone
  supuestos en vez de interrogar) y lee automáticamente las URLs que pegues para
  dar contexto de rediseño (título, encabezados, navegación, acciones y texto).
- **Contexto del proyecto**: el asistente y Roadmap Scoper leen `AGENTS.md` y
  `README.md` del directorio de trabajo (cacheado 15 s) y lo inyectan en el
  prompt para respetar el stack y las convenciones.
- **`/projects`**: cada ejecución de una herramienta se guarda automáticamente
  (`prompt`, JSON, texto o score). Puedes buscar, filtrar, copiar, renombrar,
  eliminar y reabrir la consulta. Las respuestas del asistente también se pueden
  guardar con el botón **Guardar**.
- **Roadmap Scoper**: con solo la idea genera sugerencias, preguntas clave,
  riesgos y un brief técnico completo; si indicas una URL existente, la usa como
  referencia real para el rediseño.

## Comandos

| Comando                        | Acción                                      |
| :----------------------------- | :------------------------------------------ |
| `bun dev`                      | Astro SSR local (Node) en localhost:4321    |
| `bun build`                    | Build SSR local a `./dist` (Neon/Ollama)    |
| `bun run build:worker`         | Build SSR para Cloudflare a `./dist-worker` |
| `bun run deploy`               | Build Worker + deploy a producción          |
| `bun run deploy:static`        | Build SPA estática + deploy (alternativa)   |
| `bun run build:static`         | Build 100% estático a `./dist-static`       |
| `bun run preview:static`       | Sirve `dist-static/` en localhost:4322      |
| `cd workers && bun run dev`    | Worker Hono aislado en localhost:8787       |
| `cd workers && bun run deploy` | Despliega el Worker Hono a Cloudflare       |

## Despliegue en Cloudflare (SSR + Neon)

Producción es SSR real con `astro.config.cloudflare.mjs` y
`@astrojs/cloudflare`. La app corre en el Worker `suite-vivirdeia`, enlazado a
`https://suite.senseikatana.com`, y usa Neon para auth (Better Auth), CRM y
proyectos.

### Secretos del Worker (una sola vez)

```bash
bunx wrangler secret put DATABASE_URL        # cadena pooled de Neon
bunx wrangler secret put BETTER_AUTH_SECRET
bunx wrangler secret put SECRETS_KEY
bunx wrangler secret put BETTER_AUTH_URL     # https://suite.senseikatana.com
bunx wrangler secret put APP_ORIGIN          # https://suite.senseikatana.com
```

Los secretos persisten por nombre de Worker entre deploys. No se declaran en
`wrangler.ssr.jsonc`.

### Deploy

```bash
bun run deploy
```

- Compila a `dist-worker/` y ejecuta
  `wrangler deploy --config dist-worker/server/wrangler.json`.
- Los secretos **no** se incrustan en el bundle: en Workers `getEnv` lee el
  binding `env` de `cloudflare:workers` (alias de Vite en
  `astro.config.cloudflare.mjs`); en local lee `process.env` (Bun carga
  `.env`). El build fija `envDir` a `.env-empty` para que Vite no cargue `.env`.
- `deploy:ssr` elimina el `dist-worker/server/.dev.vars` que genera el adaptador
  antes de subir el Worker.
- `workers_dev: false`: la única URL pública es el dominio.
- Cabeceras de seguridad en el middleware (`X-Frame-Options`, `nosniff`,
  `Referrer-Policy`, `Permissions-Policy`, HSTS) y caché inmutable para
  `/_astro/*` en `public/_headers`.
- Las rutas protegidas redirigen a `/login` **sin** `?next=`.

### IA en producción

El Worker no puede alcanzar un Ollama en `localhost`. Para que el asistente y
las herramientas funcionen en el dominio, configura un proveedor en la nube.

**TokenHarbor (gateway compatible con OpenAI).** Una sola clave `thk_live_…`
para OpenAI, Anthropic, DeepSeek, Qwen, Gemini, etc. En `.env` local:

```dotenv
AI_PROVIDER=openai
OPENAI_BASE_URL=https://tokenharbor.ai/v1
OPENAI_API_KEY=thk_live_...
OPENAI_MODEL=deepseek-v4.1-flash:free
```

Y en el Worker de producción:

```bash
bunx wrangler secret put AI_PROVIDER        --name suite-vivirdeia   # openai
bunx wrangler secret put OPENAI_BASE_URL    --name suite-vivirdeia   # https://tokenharbor.ai/v1
bunx wrangler secret put OPENAI_API_KEY     --name suite-vivirdeia   # thk_live_...
bunx wrangler secret put OPENAI_MODEL       --name suite-vivirdeia   # p. ej. deepseek-v4.1-flash:free
```

`OPENAI_BASE_URL` sirve para cualquier gateway OpenAI (TokenHarbor, OpenRouter,
vLLM…). Sin `OPENAI_BASE_URL` se usa `https://api.openai.com/v1`.

Con OpenAI o Groq directos:

```bash
bunx wrangler secret put AI_PROVIDER          # openai | groq | anthropic
bunx wrangler secret put OPENAI_API_KEY       # o GROQ_API_KEY / ANTHROPIC_API_KEY
```

Sin esos secretos la app funciona, pero las llamadas a IA fallan con un error
de red. En local se sigue usando Ollama según `.env`.

### Dominio y DNS

El dominio se enlaza **una sola vez** como custom domain y no se declara en
`wrangler.ssr.jsonc` (declararlo falla si ya existe un registro DNS previo).

1. En Cloudflare → `senseikatana.com` → **DNS → Records**, borra cualquier
   registro `suite` (A/CNAME) que apunte a otro hosting.
2. En **Workers & Pages → suite-vivirdeia → Settings → Domains & Routes**, añade
   `suite.senseikatana.com` como custom domain.

También por API:

```bash
curl -X PUT "https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/workers/domains" \
  -H "Authorization: Bearer <TOKEN con Workers y DNS>" \
  -H "content-type: application/json" \
  -d '{"environment":"production","hostname":"suite.senseikatana.com","service":"suite-vivirdeia","zone_id":"<ZONE_ID>","zone_name":"senseikatana.com"}'
```

## Modo estático (alternativa sin servidor)

El build estático (`astro.config.static.mjs` + `static-src/`) publica la suite
como SPA: no hay API ni base de datos. Sirve para cualquier hosting de archivos.

- **Auth local:** crear cuenta en `/register`. Usuarios y sesión viven en
  `localStorage` (hash SHA-256 con sal). No es seguridad real: cualquiera con
  acceso al navegador puede leer los datos.
- **Datos locales:** proyectos, CRM (`clients`/`contacts`/`campaigns`) y
  actividad se guardan en `localStorage`, aislados por usuario. Desde
  **Ajustes → Datos locales** puedes exportarlos a JSON o borrarlos.
- **API simulada:** `static-src/lib/api-shim.ts` intercepta `fetch("/api/*")` y
  responde con el registry real de herramientas (`workers/src/lib/tools`). Los
  componentes Vue existentes funcionan sin cambios.
- **IA:** el navegador llama directamente al proveedor configurado en Ajustes
  (Ollama/OpenAI/Groq/Anthropic). En una página HTTPS, Ollama en
  `http://localhost:11434` queda bloqueado por contenido mixto: expón Ollama con
  un túnel HTTPS o usa un proveedor en la nube. Para Ollama en local:
  `OLLAMA_ORIGINS="*" ollama serve`.
- **Contexto:** `AGENTS.md`, `README.md` y `ARCHITECTURE.md` se incrustan en el
  bundle con `?raw`; el asistente los lee sin `node:fs`.

```bash
bun run deploy:static    # build + wrangler deploy (sustituye el Worker SSR)
```

> Desplegar el modo estático sobre el mismo Worker reemplaza el SSR: la auth
> pasa a `localStorage` y los datos de Neon dejan de ser accesibles. Para volver
> al SSR, ejecuta `bun run deploy`.

### Surge

```bash
bun run deploy:surge    # build + surge dist-static/ suite.senseikatana.com
```

Surge usa `200.html` como fallback de SPA; el script de build lo genera.
