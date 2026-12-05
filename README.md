# Mi Suite

Clon funcional (legítimo, para uso personal y demostración técnica) de una suite
SaaS de herramientas de IA para agencias. Stack propio, arquitectura limpia, sin
marcas ni prompts propietarios de terceros.

- **Frontend:** Astro 7 SSR (`@astrojs/node` en local, `@astrojs/cloudflare` en producción) + View Transitions (`ClientRouter`) + islas Vue 3 + shadcn-vue / Tailwind v4.
- **Backend:** Cloudflare Workers + Hono. Auth (Better Auth), IA y base de datos.
- **Base de datos:** Neon (Postgres serverless) vía Drizzle + driver HTTP.
- **IA:** cliente modular (OpenAI / Groq / Anthropic / Ollama) por `AI_PROVIDER`.

Ver [`ARCHITECTURE.md`](./ARCHITECTURE.md) para el diseño y la guía de setup, y la
[**wiki**](./wiki/README.md) para la documentación completa (arquitectura,
despliegue, variables, base de datos, API, seguridad y Telegram paso a paso).

## Estructura rápida

```text
.
├── src/
│   ├── Features/ # Monolito modular: Support, Assistant, Knowledge, Tools…
│   ├── Platform/ # Env, Database y Auth (infraestructura transversal)
│   ├── Shared/   # Utilidades puras compartidas (UI + servidor)
│   ├── pages/    # Rutas Astro + endpoints Hono (envoltorios finos)
│   └── components/ # UI genérica (shadcn-vue, tablas, formularios)
├── workers/      # Motor del Worker (esquema DB, auth, IA, prompts, crypto)
├── scripts/      # Release, seguridad y guardia de arquitectura
└── shared/       # Contrato TypeScript compartido (sin runtime)
```

Cada feature expone una **facade singleton** con métodos flecha (`support.*`,
`assistant.*`, `knowledge.*`…) y crea solo las capas que necesita. La
arquitectura, la regla de dependencias y el patrón de facade están en
[`ARCHITECTURE.md`](./ARCHITECTURE.md),
[`src/Features/README.md`](./src/Features/README.md) y
[`wiki/13-arquitectura-por-features.md`](./wiki/13-arquitectura-por-features.md).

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

## Ayuda pública, equipo y Telegram

- **`/support`**: chat público (es/ca/en/fr) con el asistente entrenado con los
  documentos marcados como `public` en la base de conocimiento. Si el visitante
  pide una persona o el asistente no sabe responder, la conversación pasa a
  `waiting` y se avisa al equipo.
- **`/team`**: bandeja interna (requiere sesión) para ver conversaciones web y
  de Telegram, filtrar por estado, atender, responder, cerrar y reabrir.
- **Telegram Bot API**: webhook `POST /api/telegram` con verificación del
  `X-Telegram-Bot-Api-Secret-Token`. Cada chat se atiende con una instancia
  durable de `TelegramAgent` (`Durable Object`): deduplicación persistente por
  `update_id`, cola FIFO con reintentos y estado del chat. Sin
  `TELEGRAM_BOT_TOKEN` el canal queda en **modo solo-historial**: se guardan los
  mensajes pero no se envían respuestas.

### Variables de la ayuda (Worker)

```bash
# Cuenta que recibe las conversaciones (si no, la cuenta más antigua).
bunx wrangler secret put SUPPORT_OWNER_EMAIL --name suite-vivirdeia

# Telegram Bot API (BotFather).
bunx wrangler secret put TELEGRAM_BOT_TOKEN       --name suite-vivirdeia
bunx wrangler secret put TELEGRAM_WEBHOOK_SECRET  --name suite-vivirdeia
# Usuario público del bot (sin @) para el botón de /support.
bunx wrangler secret put TELEGRAM_PUBLIC_USERNAME --name suite-vivirdeia
```

El detalle de cómo crear el bot con BotFather está en
[`wiki/07-telegram-paso-a-paso.md`](./wiki/07-telegram-paso-a-paso.md).

### Telegram durable (Durable Object)

`wrangler.ssr.jsonc` declara el binding y la migración del Agent:

```jsonc
"durable_objects": {
  "bindings": [{ "name": "TELEGRAM_AGENT", "class_name": "TelegramAgent" }],
},
"migrations": [{ "tag": "v1", "new_sqlite_classes": ["TelegramAgent"] }],
```

La clase se exporta desde `src/worker-entry.ts`, que envuelve el entrypoint SSR
de Astro. `bun run deploy` aplica la migración la primera vez; no hace falta un
comando aparte. El historial sigue en Neon (`conversation` /
`conversation_message`); el DO guarda solo el cursor de updates y metadatos.

## Seguridad

- **Sin secretos en git:** el `.env` local está ignorado y con permisos `600`;
  solo se versiona `.env.example` con placeholders. La evidencia reproducible
  (historial, índice y alertas de GitHub) y la política completa están en
  [`SECURITY.md`](./SECURITY.md).
- **Detección continua:** GitGuardian en CI (opcional con
  `GITGUARDIAN_API_KEY`), hook de pre-commit con `ggshield` y comprobaciones
  locales con `bun run security:scan`.
- **Dependencias:** `bun audit --production` actúa como puerta en CI y
  Dependabot propone actualizaciones semanales.
- **Modelo de seguridad y runbook:** [`wiki/11-seguridad.md`](./wiki/11-seguridad.md).

```bash
bun run security:scan       # .env, ficheros sensibles, patrones y auditoría
bun run security:incidents  # listar/resolver incidentes de GitGuardian (dry-run)
bun audit --production      # CVEs de dependencias de producción
```

## Comandos

### Desarrollo

| Comando                                          | Acción                                             |
| :----------------------------------------------- | :------------------------------------------------- |
| `bun install`                                    | Instala dependencias (raíz).                       |
| `bun run dev`                                    | Astro SSR local (Node) en `http://localhost:4321`. |
| `bun --env-file=.env run astro dev --background` | Igual, en segundo plano y cargando `.env`.         |
| `bunx astro dev status` / `stop` / `logs`        | Gestiona el servidor en segundo plano.             |

### Calidad y build

| Comando                | Acción                                              |
| :--------------------- | :-------------------------------------------------- |
| `bun run check`        | `astro check` (tipos en `.astro`, `.ts` y `.vue`).  |
| `bun test`             | Tests con `bun test` (94 tests).                    |
| `bun run lint`         | ESLint (0 errores esperados; 2 avisos de `v-html`). |
| `bun run format`       | Prettier sobre todo el repo.                        |
| `bun run clean`        | `rimraf` de `dist`, `dist-worker` y `artifacts`.    |
| `bun run build`        | Limpia `dist` y build SSR local (Node).             |
| `bun run build:worker` | Limpia `dist-worker` y build SSR para Cloudflare.   |
| `bun run preview`      | Sirve el build local.                               |

### Base de datos (Neon + Drizzle)

Ejecutar desde la raíz. Usa `DATABASE_URL` del `.env` de la raíz.

| Comando                      | Acción                                                 |
| :--------------------------- | :----------------------------------------------------- |
| `bun run db:generate`        | Genera una migración desde `workers/src/db/schema.ts`. |
| `bun run db:migrate`         | Aplica migraciones pendientes a Neon.                  |
| `bun run db:push`            | Sincroniza el esquema sin migración (solo prototipos). |
| `bun run auth:generate`      | Regenera el esquema de Better Auth.                    |
| `bun run typecheck:worker`   | `tsc --noEmit` del motor backend (`workers/`).         |
| `bun run architecture:check` | Valida que Domain/UseCases/UI no importen frameworks.  |

> La carpeta `workers/drizzle/` está ignorada por git. Si quieres versionar las
> migraciones, elimina `workers/drizzle/` de `.gitignore`.

### Producción

| Comando                                                 | Acción                                             |
| :------------------------------------------------------ | :------------------------------------------------- |
| `bun run deploy`                                        | Build Worker + deploy a producción (`deploy:ssr`). |
| `bun run deploy:ssr`                                    | Igual, sin pasar por el alias `deploy`.            |
| `bun run release:assets -- vX.Y.Z`                      | Empaqueta `dist-worker` en `artifacts/` (release). |
| `bunx wrangler tail suite-vivirdeia`                    | Logs en vivo del Worker desplegado.                |
| `bunx wrangler deployments list --name suite-vivirdeia` | Historial de versiones.                            |

### Release y artefactos

El versionado lo gestiona la función de shell `onGit` (`onGit push -r` /
`onGit release`), no este repositorio: calcula el SemVer, sincroniza
`package.json`/`README.md`, escribe el `CHANGELOG.md`, crea y sube el tag y crea
el GitHub Release. El hook global de `onGit` ejecuta después este repo para
empaquetar el Worker y sube los assets con
`gh release upload "$tag" artifacts/* --clobber`.

```bash
bun run release:assets -- v0.4.1
# equivale a: bash scripts/release-assets.sh v0.4.1
```

El tag es el primer argumento; la versión del nombre de archivo sale de él
(sin la `v`). El comando ejecuta `build:worker` y deja en `artifacts/` (ignorado
por git):

| Archivo                                | Contenido                                            |
| :------------------------------------- | :--------------------------------------------------- |
| `suite-vivirdeia-v0.4.1-worker.tar.gz` | Build SSR completo (`dist-worker/`) para Unix.       |
| `suite-vivirdeia-v0.4.1-worker.zip`    | El mismo build en zip (Windows y descargas simples). |
| `SHA256SUMS`                           | SHA-256 de los dos archivos anteriores.              |

Antes de empaquetar verifica que no haya `.env`, `.dev.vars`, `node_modules`,
`.git` ni valores del `.env` local dentro del build, y muestra tamaños y
checksums. Los **Source code** (tar.gz/zip) que añade GitHub a cada Release son
automáticos y no sustituyen a estos artefactos: contienen el código, no el
build desplegable. Para verificar una descarga:

```bash
(cd artifacts && sha256sum -c SHA256SUMS)
```

### Verificación tras desplegar

```bash
curl -s https://suite.senseikatana.com/api/health
for p in support en/support ca/support fr/support; do
  curl -s -o /dev/null -w "$p %{http_code}\n" "https://suite.senseikatana.com/$p"
done
curl -sI https://suite.senseikatana.com/support | grep -i content-language
curl -s -o /dev/null -w "team %{http_code}\n" https://suite.senseikatana.com/api/team/conversations
curl -s -o /dev/null -w "tg %{http_code}\n" \
  -X POST https://suite.senseikatana.com/api/telegram \
  -H 'content-type: application/json' \
  -H 'x-telegram-bot-api-secret-token: x' \
  -d '{}'
```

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
bunx wrangler secret put APP_ORIGIN_REMOTE   # https://suite.senseikatana.com (opcional)
```

Los secretos persisten por nombre de Worker entre deploys. No se declaran en
`wrangler.ssr.jsonc`. Para listar los nombres configurados (sin valores):

```bash
bunx wrangler secret list --name suite-vivirdeia
```

La lista completa y para qué sirve cada variable está en
[`wiki/03-variables-de-entorno.md`](./wiki/03-variables-de-entorno.md).

### Deploy

```bash
bun run deploy
```

- Compila a `dist-worker/` y ejecuta
  `wrangler deploy --config dist-worker/server/wrangler.json`.
- El build incluye `durable_objects.bindings` y `migrations` de
  `wrangler.ssr.jsonc`; el entry generado exporta `TelegramAgent`. El primer
  deploy aplica la migración `v1` (`new_sqlite_classes`) sin pasos extra.
- Los secretos **no** se incrustan en el bundle: en Workers `getEnv` lee el
  binding `env` de `cloudflare:workers` (alias de Vite en
  `astro.config.cloudflare.mjs`); en local lee `process.env` (Bun carga
  `.env`). El build fija `envDir: false` para que Vite no cargue `.env`.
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

**Radium AI Cloud (proveedor por defecto de la plantilla).** Habla el wire
format de OpenAI, así que reutiliza el driver compatible. En `.env` local:

```dotenv
AI_PROVIDER=radium
RADIUM_BASE_URL=https://api.radium.cloud/v1
RADIUM_API_KEY=sk-...
RADIUM_MODEL=hal-2.0-preview
```

Y en el Worker de producción:

```bash
bunx wrangler secret put AI_PROVIDER       --name suite-vivirdeia   # radium
bunx wrangler secret put RADIUM_BASE_URL   --name suite-vivirdeia   # https://api.radium.cloud/v1
bunx wrangler secret put RADIUM_API_KEY    --name suite-vivirdeia   # sk-...
bunx wrangler secret put RADIUM_MODEL      --name suite-vivirdeia   # p. ej. hal-2.0-preview
```

`RADIUM_BASE_URL` se fuerza a HTTPS cuando el host es remoto para no enviar la
API key en claro. `RADIUM_URL` se acepta como alias.

**Cualquier gateway compatible con OpenAI.** Para OpenAI, TokenHarbor,
OpenRouter, vLLM, etc. usa `AI_PROVIDER=openai`:

```dotenv
AI_PROVIDER=openai
OPENAI_BASE_URL=https://tokenharbor.ai/v1
OPENAI_API_KEY=thk_live_...
OPENAI_MODEL=deepseek-v4.1-flash:free
```

Sin `OPENAI_BASE_URL` se usa `https://api.openai.com/v1`.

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
