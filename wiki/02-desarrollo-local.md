# 02 · Desarrollo local

## Requisitos

- Bun ≥ 1.x
- Node ≥ 22.23.4 (para herramientas que lo exijan)
- Cuenta de Neon con una base Postgres
- Opcional: cuenta de Cloudflare para desplegar

## Puesta en marcha

```bash
git clone git@github.com:senseikatana/suite-vivirdeia.git
cd suite-vivirdeia
bun install

cp .env.example .env
# Rellena DATABASE_URL, BETTER_AUTH_SECRET, SECRETS_KEY y el proveedor de IA.
```

### Variables mínimas para arrancar

```dotenv
DATABASE_URL=postgresql://...neon.tech/neondb?sslmode=require
BETTER_AUTH_URL=http://localhost:4321
APP_ORIGIN=http://localhost:4321
BETTER_AUTH_SECRET=<openssl rand -base64 32>
SECRETS_KEY=<openssl rand -base64 32>

AI_PROVIDER=ollama
OLLAMA_URL=http://localhost:11434
OLLAMA_MODEL=qwen2.5-coder:7b
```

Sin Ollama local, usa Radium u otro proveedor en la nube (ver
[03 · Variables](./03-variables-de-entorno.md)).

### Migraciones

`workers/` es el motor backend de la app (no un Worker independiente): comparte
las dependencias de la raíz. Los comandos se ejecutan desde la raíz y usan el
`DATABASE_URL` del `.env` de la raíz.

```bash
bun run db:migrate   # aplica las migraciones pendientes a Neon
```

### Arrancar

```bash
bun run dev
# o, si prefieres controlar el proceso en segundo plano:
bun --env-file=.env run astro dev --background
bunx astro dev status
bunx astro dev logs
bunx astro dev stop
```

Abre <http://localhost:4321>. La primera vez, regístrate en `/register`; esa
cuenta será la receptora de la ayuda pública si no defines
`SUPPORT_OWNER_EMAIL`.

## Comandos de calidad

```bash
bun run check     # astro check
bun test          # 75 tests
bun run lint      # ESLint
bun run format    # Prettier
```

Los dos avisos de `vue/no-v-html` en `SupportChat.vue` y `TeamInbox.vue` son
esperados: el Markdown se renderiza con `html: false`, pero el linter no puede
saberlo.

## Tareas frecuentes

### Añadir una página

1. Crea `src/pages/<ruta>.astro`.
2. Usa `BaseLayout` (privado) o `PublicLayout` (público).
3. Obtén el idioma con `Astro.locals.locale ?? defaultLocale`.
4. Traduce con `createTranslator(locale)` y `t("clave")`.
5. Añade la clave a los **cuatro** JSON de `src/i18n/locales/`.
6. Si es pública, añade el prefijo a `PUBLIC_PREFIXES` en `src/middleware.ts`.

### Añadir una herramienta

1. Crea `workers/src/lib/tools/definitions/<slug>.ts` con metadata y `run()`.
2. Regístrala en `definitions/index.ts`.
3. Añade sus textos en `src/i18n/locales/*.json` bajo `tools.<slug>`.
4. Verifica el catálogo: `GET /api/tools` y `/tools/catalog`.

### Añadir una traducción

```text
src/i18n/locales/es.json  → fuente de verdad (tipado)
src/i18n/locales/ca.json
src/i18n/locales/en.json
src/i18n/locales/fr.json
```

Si falta una clave en un idioma, el traductor cae al español; aun así, añádela
en los cuatro para evitar texto mezclado.

### Probar el asistente público sin Telegram

```bash
EXID="dev-$(date +%s)-12345678"
ID=$(curl -s -X POST http://localhost:4321/api/public/conversations \
  -H 'content-type: application/json' \
  -d "{\"externalId\":\"$EXID\"}" | python3 -c 'import json,sys;print(json.load(sys.stdin)["conversation"]["id"])')

curl -s -X POST "http://localhost:4321/api/public/conversations/$ID/messages" \
  -H 'content-type: application/json' \
  -d '{"content":"Hola, quiero hablar con una persona","locale":"es"}'
```

Respuesta esperada: `status:"waiting"` y `handoff:true`.

## Depuración

- **Logs del servidor:** `bunx astro dev logs`.
- **Salud de IA:** `curl -s localhost:4321/api/health`.
- **Base de datos:** Neon SQL Editor o `psql "$DATABASE_URL"`.
- **Sesión:** si `/` redirige a `/login`, borra cookies o revisa
  `BETTER_AUTH_SECRET`/`BETTER_AUTH_URL`.

## Notas

- No uses `bunx astro dev` sin `.env`: el código lee `process.env` y no verá las
  variables. Usa `bun run dev` (Bun carga `.env`) o `bun --env-file=.env run ...`.
- El puerto por defecto es `4321`. La app corre el SSR completo (Astro + APIs
  Hono) en el mismo proceso; no hay un segundo Worker en `:8787`.
- El contexto del proyecto se inyecta en build con `import.meta.glob`; al editar
  `AGENTS.md`/`README.md`, Vite recarga el módulo en desarrollo.
