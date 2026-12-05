# 01 · Arquitectura

## Resumen

Mi Suite es una aplicación **SSR** con dos runtimes:

- **Local:** Astro + adaptador Node (`astro.config.mjs`), pensado para
  desarrollo con Bun.
- **Producción:** Astro + adaptador Cloudflare (`astro.config.cloudflare.mjs`),
  desplegado como Worker con assets estáticos.

El mismo código de negocio corre en ambos. La diferencia de entorno se resuelve
con un alias de Vite:

| Módulo                                          | Node                             | Cloudflare                                 |
| :---------------------------------------------- | :------------------------------- | :----------------------------------------- |
| `@/Platform/Env/Env`                            | `Env.ts` → `process.env`         | `EnvCloudflare.ts` → `cloudflare:workers`  |
| `@/Features/Support/Adapters/Telegram/Dispatch` | `Dispatch.ts` → procesa en línea | `DispatchCloudflare.ts` → `getAgentByName` |

Los secretos **nunca** se incrustan en el bundle de producción: el build usa
`envDir: "./env-empty"` para que Vite no cargue `.env`.

## Capas

```text
Navegador
  │  HTML SSR + islas Vue (chat, wizard, tablas, bandeja)
  ▼
Astro SSR (middleware propio)
  │  · resuelve idioma y sesión
  │  · protege rutas y sirve /support público
  │  · reescribe /en/... → ruta interna sin prefijo
  ▼
Endpoints /api/* (Hono montado dentro de Astro)
  │  · validación con Zod
  │  · sesión desde locals (Better Auth)
  ▼
Features (src/Features/<Feature>/UseCases)
  │  · soporte, asistente, conocimiento, herramientas, CRUD
  ▼
Puertos ──► Adapters (Drizzle, IA, Telegram, filesystem)
  ▼
Drizzle ORM ──► Neon Postgres (driver HTTP)
                     │
IA ◄────────────────┘  Radium / OpenAI-compatible / Groq / Anthropic / Ollama
```

## Mapa del código

```text
src/
├── middleware.ts            # idioma, sesión, cabeceras, rutas públicas
├── i18n/
│   ├── index.ts             # locales, stripLocale, localizePath, traductor
│   ├── tools.ts             # metadata de herramientas traducida
│   └── locales/{es,ca,en,fr}.json
├── layouts/
│   ├── BaseLayout.astro     # shell privado: sidebar, tema, idioma, asistente
│   ├── AuthLayout.astro     # login/registro
│   ├── PublicLayout.astro   # /support
│   └── Layout.astro         # base mínima
├── components/              # UI genérica (shadcn-vue, tablas, formularios)
├── Features/
│   ├── Support/             # Domain, UseCases, Adapters (Drizzle/IA/Telegram), UI
│   ├── Assistant/           # Domain (prompt), UseCases (RunAssistant), Adapters
│   ├── Knowledge/           # Domain (full-text), UseCases, Drizzle adapter
│   ├── Tools/               # registry + definitions
│   ├── Projects/            # CRUD de proyectos
│   ├── Dashboard/           # métricas
│   ├── CRM/                 # clientes, contactos, campañas
│   ├── Activity/            # log de ejecuciones
│   └── Webhooks/            # HMAC + almacén
├── Platform/                # Env, Database, Auth
├── Shared/                  # utilidades puras compartidas
├── pages/
│   ├── api/                 # endpoints Hono (ver 10-api-http.md)
│   ├── support.astro        # ayuda pública
│   ├── team.astro           # bandeja de conversaciones
│   └── ...                  # dashboard, proyectos, CRM, ajustes
└── styles/

workers/
├── src/db/schema.ts         # esquema Drizzle completo
├── src/auth/                # Better Auth
├── src/lib/ai/              # cliente modular de IA
├── src/lib/prompt/          # ensamblado de prompts
├── src/lib/crypto.ts        # HMAC + AES
└── test/                    # tests del motor y de las features
```

## Ciclo de una petición

1. **Middleware** (`src/middleware.ts`)
   - Separa el prefijo de idioma con `stripLocale`.
   - Resuelve el idioma desde `context.originPathname` para no perderlo cuando
     `context.rewrite()` vuelve a ejecutar el middleware.
   - Añade cabeceras de seguridad y `content-language`.
   - Comprueba sesión con Better Auth; las rutas privadas sin sesión redirigen a
     `/login` (o devuelven `401` JSON si son `/api/*`).
   - Las rutas públicas (`/support`, `/api/public`, `/api/telegram`,
     `/api/health`, `/api/auth`) pasan sin sesión.

2. **Página o endpoint**
   - Las páginas cargan datos en servidor y pasan a las islas solo lo necesario
     (`messages`, `base`, datos ya serializados).
   - Los endpoints envuelven una app Hono y llaman a `getEnv(locals)`.

3. **Dominio**
   - Toda consulta filtra por `owner_id` derivado de la sesión.
   - Las respuestas se normalizan y se devuelven como JSON o se renderizan.

## Decisiones de diseño

- **Telegram durable.** En producción el webhook delega en un `TelegramAgent`
  (una instancia por `chat_id`, un Durable Object con SQLite). El DO deduplica
  `update_id`, encola los turnos y reintenta envíos; Neon sigue siendo la
  fuente de verdad del historial. En local (Node) no hay DO y el webhook
  procesa en línea.
- **Open/Closed en herramientas.** Añadir una herramienta es crear un módulo en
  `src/Features/Tools/Definitions/` y registrarlo; ni rutas ni frontend cambian.
- **Prompts en servidor.** El cliente solo recibe metadata y preguntas.
- **Markdown seguro.** El asistente puede devolver Markdown; se renderiza con
  `markdown-it` y `html: false`.
- **Un solo contrato de entorno.** `Platform/Env/EnvShared.ts` normaliza valores
  y `describeAI()` alimenta `/api/health` y ajustes.
- **Idioma manual.** `i18n.routing: "manual"` evita redirecciones automáticas de
  Astro; el middleware controla el prefijo y la canonicalización `/es/...` →
  `/...` con `301`.

## IA

`workers/src/lib/ai/` expone `createAIClient(env)` y un método `complete()`.
Proveedores soportados:

- `radium` (compatible OpenAI; por defecto en producción)
- `openai` (cualquier gateway compatible: OpenRouter, TokenHarbor, vLLM…)
- `groq`
- `anthropic`
- `ollama` (solo local)

El proveedor se selecciona con `AI_PROVIDER`; los modelos y URLs tienen valores
por defecto razonables. Ver [05 · IA y asistentes](./05-ia-y-asistentes.md).
