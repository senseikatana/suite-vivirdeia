# AGENTS.md — guía para agentes

Suíte de herramientas de IA (Astro SSR + islas Vue + Hono + Neon). Producción
en Cloudflare Workers: `https://suite.senseikatana.com`. Documentación completa
en [`wiki/README.md`](./wiki/README.md).

## Comandos

### Desarrollo

```bash
bun install
bun run dev                                  # Astro local (Node) en :4321
bun --env-file=.env run astro dev --background
bunx astro dev status | stop | logs          # servidor en segundo plano
```

Usa siempre el servidor en segundo plano (`--background`) y gestiónalo con
`astro dev status/stop/logs`; no dejes procesos en primer plano.

### Calidad (obligatorio antes de commit)

```bash
bun run check              # astro check: 0 errores esperados
bun test                   # 94 tests
bun run lint               # 0 errores; 2 avisos v-html son esperados
bun run architecture:check # Domain/UseCases/UI sin frameworks ni adaptadores
```

### Build y despliegue

```bash
bun run clean          # rimraf dist, dist-worker y artifacts
bun run build          # SSR local (Node) -> ./dist
bun run build:worker   # SSR Cloudflare -> ./dist-worker
bun run deploy         # clean dist-worker + build:worker + wrangler deploy
bunx wrangler tail suite-vivirdeia
```

Los builds limpian su carpeta de salida con `rimraf` antes de regenerarla. El
`envDir` del build Cloudflare es `false` (no hay carpeta `env-empty`).

Verifica tras desplegar:

```bash
curl -s https://suite.senseikatana.com/api/health
for p in support en/support ca/support fr/support; do
  curl -s -o /dev/null -w "$p %{http_code}\n" "https://suite.senseikatana.com/$p"
done
curl -s -o /dev/null -w "team %{http_code}\n" https://suite.senseikatana.com/api/team/conversations
```

`bun run deploy` imprime “No targets deployed” por el custom domain: es normal.

### Base de datos (desde la raíz)

```bash
bun run db:generate     # nueva migración desde workers/src/db/schema.ts
bun run db:migrate      # aplica migraciones a Neon
bun run db:push         # solo prototipos: sincroniza sin migración
bun run auth:generate   # regenera el esquema de Better Auth
bun run typecheck:worker # tsc del motor backend (workers/)
```

`workers/drizzle/` está en `.gitignore`: las migraciones no se versionan por
defecto (el SQL se aplica a Neon). Si una tarea exige versionarlas, quita
`workers/drizzle/` del ignore y avísalo.

## Entorno

- Local: un único `.env` en la raíz (lo carga Bun al usar `bun run`). Nunca
  commitees `.env` ni valores reales. `.env.example` replica las claves.
- `workers/` ya **no** es un Worker independiente: es el motor backend que
  importa la app vía el alias `@workers/*`. No tiene `package.json`,
  `node_modules` ni lockfile propios; usa las dependencias de la raíz.
- Producción: secretos del Worker con
  `wrangler secret put NOMBRE --name suite-vivirdeia`. No se declaran en
  `wrangler.ssr.jsonc` ni se incrustan en el bundle: `getEnv` lee
  `cloudflare:workers` en Workers y `process.env` en Node (alias de Vite en
  `astro.config.cloudflare.mjs`).
- No ejecutes `wrangler secret put` con valores reales desde código ni los
  escribas en archivos versionados. Pide al usuario que los introduzca.
- Variables y cómo obtenerlas: [`wiki/03-variables-de-entorno.md`](./wiki/03-variables-de-entorno.md).

## Convenciones del proyecto

- **Arquitectura:** monolito modular por features en `src/Features/<Feature>/`
  con **capas opcionales** (`Domain`, `UseCases`, `Adapters`, `UI`) y una
  **facade singleton** con métodos flecha en `index.ts`. Las rutas y páginas
  consumen la facade (`support.*`, `assistant.*`, `knowledge.*`…), no los
  adaptadores. `Domain` y `UseCases` no importan Astro, Hono, Drizzle, Vue,
  `@/Platform` ni adaptadores; los adaptadores implementan los puertos.
  `Projects`, `Dashboard`, `CRM`, `Activity` y `Webhooks` usan solo las capas que
  necesitan; `src/Platform` (Env/Database/Auth) y `src/Shared` son
  transversales. Se valida con `bun run architecture:check`. Referencia:
  [`ARCHITECTURE.md`](./ARCHITECTURE.md),
  [`src/Features/README.md`](./src/Features/README.md) y
  [`wiki/13-arquitectura-por-features.md`](./wiki/13-arquitectura-por-features.md).
- **i18n:** es/ca/en/fr. Español sin prefijo; el resto con `/ca`, `/en`, `/fr`.
  El middleware reescribe a la ruta interna y resuelve el idioma desde
  `context.originPathname` (la reescritura vuelve a ejecutar el middleware).
  Añadir texto = clave nueva en los **cuatro** JSON de `src/i18n/locales/`.
  Las islas Vue reciben `messages` y `base`; usan `translate()`, no importan los
  JSON completos.
- **Rutas públicas:** `/login`, `/register`, `/support`, `/api/auth`,
  `/api/health`, `/api/public`, `/api/telegram` (ver `src/middleware.ts`). Las
  `api/*` sin sesión devuelven 401 JSON, no un redirect HTML.
- **Seguridad:** `owner_id` sale siempre de la sesión, nunca del body. Webhooks
  con HMAC-SHA256 y secretos cifrados con AES-256-GCM (`SECRETS_KEY`).
  Markdown se renderiza con `markdown-it` y `html: false`.
- **Base de datos:** Drizzle + driver HTTP de Neon. Toda tabla de dominio lleva
  `owner_id` con FK a `user.id` y cascada. El conocimiento tiene `visibility`
  (`private` = asistente interno, `public` = ayuda web/Telegram).
- **Ayuda pública:** estados `bot → waiting → human → closed`. Se deriva cuando
  el visitante pide persona o el asistente responde con incertidumbre
  (`wantsHuman` / `looksUncertain` en `src/Features/Support/Domain/HandoffRules.ts`).
- **Estilo:** componentes shadcn-vue/Tailwind v4, iconos `@lucide/*`. En
  `@lucide/astro` 1.88 no existen `Trash2`/`Loader2`: usar `Trash`/`LoaderCircle`.
- **Git:** husky + lint-staged ejecutan ESLint/Prettier al commitear. No saltes
  los hooks sin motivo.

## Documentación

- Wiki del proyecto: [`wiki/README.md`](./wiki/README.md)
- Arquitectura: [`ARCHITECTURE.md`](./ARCHITECTURE.md)
- Astro: https://docs.astro.build
  - [Rutas, rutas dinámicas y middleware](https://docs.astro.build/en/guides/routing/)
  - [Componentes Astro](https://docs.astro.build/en/basics/astro-components/)
  - [Islas y frameworks](https://docs.astro.build/en/guides/framework-components/)
  - [Contenido](https://docs.astro.build/en/guides/content-collections/)
  - [Estilos y Tailwind](https://docs.astro.build/en/guides/styling/)
  - [Internacionalización](https://docs.astro.build/en/guides/internationalization/)
- Cloudflare Workers: https://developers.cloudflare.com/workers/
- Drizzle: https://orm.drizzle.team/docs/overview
- Better Auth: https://www.better-auth.com/docs
- Telegram Bot API: https://core.telegram.org/bots/api
