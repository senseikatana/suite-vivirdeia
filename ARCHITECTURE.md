# Arquitectura — Mi Suite

## Decisión

Mi Suite es un **monolito modular por features** (Vertical Slice) con la **regla
de dependencias de Clean Architecture** aplicada dentro de cada feature. No es
Clean Architecture “de manual”: no hay capas globales ni un `entities/` para cada
tabla. Cada capacidad de negocio vive en `src/Features/<Feature>/` y contiene lo
que necesita:

```text
src/Features/<Feature>/
├── Domain/        # Reglas, tipos y puertos. TypeScript puro.
├── UseCases/      # Casos de uso. Orquestan Domain + puertos.
├── Adapters/      # Drizzle, IA, Telegram, filesystem, env.
├── UI/            # Islas Vue específicas de la feature.
└── index.ts       # Composition root: une adaptadores y casos de uso.
```

Astro, Hono y Vue son **mecanismos de entrega**, no el centro de la aplicación.
`src/pages` y `src/pages/api` se quedan como envoltorios finos que delegan en los
casos de uso.

## Estructura

```text
suite-vivirdeia/
├── src/
│   ├── Features/
│   │   ├── Support/          # Ayuda pública, bandeja y Telegram
│   │   │   ├── Domain/       # Conversation, HandoffRules, SupportAgentPolicy, Ports
│   │   │   ├── UseCases/     # OpenConversation, PostVisitorMessage, IngestTelegramMessage, ...
│   │   │   ├── Adapters/     # Drizzle, AiSupportAssistant, Telegram (Updates/Channel/Agent/Dispatch)
│   │   │   └── UI/           # SupportChat.vue, TeamInbox.vue
│   │   ├── Assistant/        # Asistente interno “Ask AI”
│   │   │   ├── Domain/       # Prompt, SiteContext, Types, Ports
│   │   │   ├── UseCases/     # RunAssistant
│   │   │   ├── Adapters/     # AiClient, KnowledgeAdapter, ProjectContext, SiteReader
│   │   │   └── UI/           # (las islas viven en src/components por ahora)
│   │   ├── Knowledge/        # Base de conocimiento + full-text
│   │   │   ├── Domain/       # Knowledge, Text, Ports
│   │   │   ├── UseCases/     # List/Get/Create/Update/Delete/Retrieve
│   │   │   └── Adapters/     # DrizzleKnowledgeRepository
│   │   ├── Tools/            # Registry + definiciones (Open/Closed)
│   │   ├── Projects/         # CRUD de proyectos
│   │   ├── Dashboard/        # Métricas del inicio
│   │   ├── CRM/              # Clientes, contactos, campañas
│   │   ├── Activity/         # Log de ejecuciones
│   │   └── Webhooks/         # HMAC + almacén de webhooks
│   ├── Platform/             # Infraestructura transversal
│   │   ├── Env/              # Env (Node), EnvCloudflare, EnvShared
│   │   ├── Database/         # getDb (Neon + Drizzle)
│   │   └── Auth/             # Better Auth
│   ├── Shared/               # Utilidades puras compartidas (UI + servidor)
│   ├── pages/                # Rutas Astro + endpoints Hono (finos)
│   ├── layouts/              # Layouts Astro
│   ├── components/           # UI genérica (shadcn-vue, tablas, formularios)
│   ├── i18n/                 # es/ca/en/fr
│   └── styles/               # Tailwind v4 + tokens
├── workers/                  # Motor/plataforma del Worker
│   ├── src/db/               # Esquema Drizzle + cliente Neon
│   ├── src/auth/             # Better Auth
│   ├── src/lib/ai/           # Proveedores de IA
│   ├── src/lib/prompt/       # Ensamblado de prompts
│   ├── src/lib/crypto.ts     # HMAC-SHA256 + AES-256-GCM
│   └── test/                 # Tests del motor y de las features
├── scripts/                  # release-assets, security-scan, check-architecture
├── wiki/                     # Documentación operativa
└── ARCHITECTURE.md           # Este documento
```

### Nombres de carpetas

- Las carpetas de arquitectura usan **PascalCase descriptivo**: `Features`,
  `Support`, `Domain`, `UseCases`, `Adapters`, `UI`, `Platform`, `Shared`.
- Se mantienen en minúsculas las carpetas impuestas por la herramienta:
  `src/pages`, `src/layouts`, `src/i18n`, `src/styles` (Astro) y `workers/`
  (motor con su propio `tsconfig`). No es una inconsistencia: es una frontera
  de herramienta.

## Regla de dependencias

| Capa       | Puede importar                                               | No puede importar                                                    |
| :--------- | :----------------------------------------------------------- | :------------------------------------------------------------------- |
| `Domain`   | `Domain` de su feature, tipos puros de `Shared`/`i18n`       | Astro, Hono, Drizzle, Vue, `@/Platform`, `Adapters`, `UI`, `node:`   |
| `UseCases` | `Domain` de su feature, puertos, API pública de otra feature | Astro, Hono, Drizzle, Vue, `@/Platform`, `Adapters`, `UI`, `node:`   |
| `Adapters` | `Domain`, `@/Platform`, `@workers/*`, SDKs concretos         | `UI` (los adaptadores no pintan)                                     |
| `UI`       | `UseCases`/tipos, `Shared`, `i18n`                           | Drizzle, `@workers/db`, `@/Platform`, `Adapters`, `UseCases` con SQL |
| `index.ts` | Todo lo anterior (composition root)                          | —                                                                    |

La regla se comprueba en local y en CI:

```bash
bun run architecture:check
```

El script `scripts/check-architecture.mjs` recorre `src/Features` y falla si
`Domain`, `UseCases` o `UI` importan algo prohibido.

## Features: cuándo usar puertos

- **Support, Assistant, Knowledge y Tools** tienen fronteras reales (IA, canal,
  persistencia, filesystem). Usan puertos + adaptadores y se prueban con dobles
  en memoria.
- **Projects, Dashboard, CRM y Activity** son CRUD simples. Usan un único módulo
  de servicio dentro de su feature; si crecen (nuevos canales, reglas,
  integraciones), se dividen en `Domain`/`UseCases`/`Adapters` sin cambiar la
  API pública.
- **Tools** ya era un registry Open/Closed: cada herramienta es un módulo en
  `src/Features/Tools/definitions/` y se registra sin tocar rutas ni frontend.

## Flujos principales

```text
[SupportChat.vue] ──POST /api/public/conversations/:id/messages──►
  Features/Support/index.ts
    └─ PostVisitorMessage (UseCase)
         ├─ ConversationRepository (puerto) ─► Drizzle/Neon
         └─ SupportAssistant (puerto) ───────► IA + Knowledge

[Telegram] ──POST /api/telegram──►
  Features/Support/Adapters/Telegram/Dispatch (alias Cloudflare)
    └─ TelegramAgent (DO por chat_id)
         └─ IngestTelegramMessage (UseCase) ─► mismos puertos

[AssistantChat.vue] ──POST /api/assistant──►
  Features/Assistant/index.ts
    └─ RunAssistant (UseCase)
         ├─ AssistantAi (puerto) ───────────► Radium/OpenAI/...
         ├─ AssistantKnowledge (puerto) ────► Features/Knowledge
         ├─ AssistantProjectContext (puerto) ► AGENTS.md/README.md
         └─ AssistantSiteReader (puerto) ───► fetch de una URL
```

## Runtimes

- **Local:** Astro + adaptador Node (`astro.config.mjs`). `Platform/Env/Env.ts`
  lee `process.env` vía Bun.
- **Producción:** Astro + adaptador Cloudflare (`astro.config.cloudflare.mjs`).
  Un alias de Vite sustituye:
  - `@/Platform/Env/Env` → `EnvCloudflare.ts` (bindings de `cloudflare:workers`).
  - `@/Features/Support/Adapters/Telegram/Dispatch` →
    `DispatchCloudflare.ts` (`getAgentByName`).
- Los secretos **nunca** se incrustan en el bundle: el build usa
  `envDir: "./env-empty"`.

## Seguridad

- `owner_id` sale siempre de la sesión o de `resolveSupportOwner` (propiedad de
  datos), nunca del body.
- `/api/team/*` exige `isSupportAgent`: allowlist `SUPPORT_AGENT_EMAILS` o el
  dueño de los datos. La sesión sola no basta.
- Webhooks: HMAC-SHA256 para integraciones; `X-Telegram-Bot-Api-Secret-Token`
  fail-closed para Telegram.
- Markdown con `html: false`.
- Secretos y rotación: [`SECURITY.md`](./SECURITY.md) y
  [`wiki/11-seguridad.md`](./wiki/11-seguridad.md).

## Añadir una feature

1. Crea `src/Features/MiFeature/`.
2. Empieza por `Domain` (tipos y reglas) y `UseCases` (puertos).
3. Implementa `Adapters` para Drizzle/IA/canal.
4. Añade `UI` solo si la feature tiene islas propias.
5. Crea `index.ts` como composition root.
6. Añade tests de casos de uso con dobles en memoria.
7. Ejecuta `bun run check`, `bun test`, `bun run architecture:check` y
   `bun run build:worker`.

## Setup y despliegue

Todo se ejecuta desde la raíz.

```sh
bun install
cp .env.example .env    # rellena DATABASE_URL, BETTER_AUTH_SECRET, SECRETS_KEY e IA
bun run db:migrate      # aplica migraciones a Neon
bun run dev             # http://localhost:4321
```

```sh
bunx wrangler secret put DATABASE_URL        --name suite-vivirdeia
bunx wrangler secret put BETTER_AUTH_SECRET  --name suite-vivirdeia
bunx wrangler secret put SECRETS_KEY          --name suite-vivirdeia
bunx wrangler secret put RADIUM_API_KEY      --name suite-vivirdeia
# …resto de variables (ver wiki/03-variables-de-entorno.md)

bun run deploy
```

> En producción, `APP_ORIGIN` y `BETTER_AUTH_URL` apuntan a
> `https://suite.senseikatana.com`. Los secretos no se declaran en
> `wrangler.ssr.jsonc` ni se incrustan en el bundle.
