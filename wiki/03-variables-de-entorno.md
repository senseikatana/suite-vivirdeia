# 03 · Variables de entorno

Hay dos fuentes:

- **Local:** un único `.env` en la raíz. Lo cargan tanto la app (`bun run dev`)
  como las CLI de Drizzle (`bun run db:*`).
- **Producción:** secretos del Worker, gestionados con `wrangler secret`.

`.env.example` replica todas las claves sin valores y sí se versiona. `.env`
está ignorado por git. `workers/` no tiene `.env` propio: reutiliza el de la
raíz.

## Tabla completa

### Núcleo (obligatorias)

| Variable             | Local | Producción | Para qué                                                                                   |
| :------------------- | :---- | :--------- | :----------------------------------------------------------------------------------------- |
| `DATABASE_URL`       | Sí    | Secreto    | Cadena **pooled** de Neon con `sslmode=require`.                                           |
| `BETTER_AUTH_URL`    | Sí    | Secreto    | URL pública para Better Auth (`http://localhost:4321` / `https://suite.senseikatana.com`). |
| `BETTER_AUTH_SECRET` | Sí    | Secreto    | Firma de sesiones. Genera con `openssl rand -base64 32`.                                   |
| `APP_ORIGIN`         | Sí    | Secreto    | Origen de confianza para auth/CORS.                                                        |
| `SECRETS_KEY`        | Sí    | Secreto    | Cifra secretos de webhooks (AES-256-GCM). 32 bytes en base64.                              |

### Producción / dominio

| Variable            | Obligatoria | Para qué                                                                           |
| :------------------ | :---------- | :--------------------------------------------------------------------------------- |
| `APP_ORIGIN_REMOTE` | Opcional    | Origen remoto adicional si hay varios dominios.                                    |
| `PUBLIC_API_URL`    | Opcional    | URL de API para builds que separan frontend/backend. El SSR actual no la necesita. |

### IA (elige un proveedor)

| Variable                                | Por defecto                                   | Para qué                                           |
| :-------------------------------------- | :-------------------------------------------- | :------------------------------------------------- |
| `AI_PROVIDER`                           | `ollama`                                      | `radium`, `openai`, `groq`, `anthropic`, `ollama`. |
| `RADIUM_API_KEY`                        | —                                             | Clave de Radium AI Cloud.                          |
| `RADIUM_BASE_URL`                       | `https://api.radium.cloud/v1`                 | Base URL compatible OpenAI.                        |
| `RADIUM_MODEL`                          | `hal-2.0`                                     | Modelo (producción usa `hal-2.0-preview`).         |
| `RADIUM_URL`                            | —                                             | Alias de `RADIUM_BASE_URL`.                        |
| `OPENAI_API_KEY`                        | —                                             | OpenAI o gateway compatible.                       |
| `OPENAI_BASE_URL`                       | `https://api.openai.com/v1`                   | Gateway (OpenRouter, TokenHarbor, vLLM…).          |
| `OPENAI_MODEL`                          | `gpt-4o-mini`                                 | Modelo.                                            |
| `GROQ_API_KEY` / `GROQ_MODEL`           | — / `llama-3.3-70b-versatile`                 | Groq.                                              |
| `ANTHROPIC_API_KEY` / `ANTHROPIC_MODEL` | — / `claude-3-5-haiku-latest`                 | Anthropic.                                         |
| `OLLAMA_URL` / `OLLAMA_MODEL`           | `http://localhost:11434` / `qwen2.5-coder:7b` | Solo local. El Worker no alcanza `localhost`.      |

`RADIUM_BASE_URL` se fuerza a HTTPS si el host es remoto, para no enviar la API
key en claro.

### Ayuda pública y Telegram (opcionales)

| Variable                   | Para qué                                                                                   |
| :------------------------- | :----------------------------------------------------------------------------------------- |
| `SUPPORT_OWNER_EMAIL`      | Cuenta que recibe las conversaciones. Si falta, se usa la cuenta más antigua.              |
| `SUPPORT_AGENT_EMAILS`     | Emails con acceso a `/team`, separados por comas. Si se omite, solo el dueño de los datos. |
| `TELEGRAM_BOT_TOKEN`       | Token del bot que da BotFather.                                                            |
| `TELEGRAM_WEBHOOK_SECRET`  | Cadena que tú eliges; valida `X-Telegram-Bot-Api-Secret-Token`.                            |
| `TELEGRAM_PUBLIC_USERNAME` | Usuario del bot (sin `@`) para el botón de `/support`.                                     |

Sin `TELEGRAM_BOT_TOKEN`, el canal funciona en **modo solo-historial** (guarda
mensajes, no envía). `TELEGRAM_WEBHOOK_SECRET` es **obligatorio** para aceptar
webhooks: sin él (o sin la cabecera correcta) `/api/telegram` responde `403`
(fail-closed), también en desarrollo.

## Ejemplo de `.env` local

```dotenv
DATABASE_URL=postgresql://user:pass@ep-xxx-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require
BETTER_AUTH_URL=http://localhost:4321
APP_ORIGIN=http://localhost:4321
BETTER_AUTH_SECRET=...
SECRETS_KEY=...

AI_PROVIDER=radium
RADIUM_BASE_URL=https://api.radium.cloud/v1
RADIUM_API_KEY=sk-...
RADIUM_MODEL=hal-2.0-preview

# Opcional
SUPPORT_OWNER_EMAIL=tu-cuenta@dominio.com
TELEGRAM_PUBLIC_USERNAME=MiSuiteBot
```

## Configurar secretos en producción

```bash
# Núcleo
bunx wrangler secret put DATABASE_URL        --name suite-vivirdeia
bunx wrangler secret put BETTER_AUTH_URL    --name suite-vivirdeia
bunx wrangler secret put BETTER_AUTH_SECRET --name suite-vivirdeia
bunx wrangler secret put APP_ORIGIN         --name suite-vivirdeia
bunx wrangler secret put SECRETS_KEY        --name suite-vivirdeia

# IA (ejemplo Radium)
bunx wrangler secret put AI_PROVIDER        --name suite-vivirdeia
bunx wrangler secret put RADIUM_BASE_URL    --name suite-vivirdeia
bunx wrangler secret put RADIUM_API_KEY     --name suite-vivirdeia
bunx wrangler secret put RADIUM_MODEL       --name suite-vivirdeia

# Ayuda
bunx wrangler secret put SUPPORT_OWNER_EMAIL  --name suite-vivirdeia
# Opcional: emails con acceso a /team, separados por comas.
bunx wrangler secret put SUPPORT_AGENT_EMAILS --name suite-vivirdeia

# Telegram
bunx wrangler secret put TELEGRAM_BOT_TOKEN       --name suite-vivirdeia
bunx wrangler secret put TELEGRAM_WEBHOOK_SECRET  --name suite-vivirdeia
bunx wrangler secret put TELEGRAM_PUBLIC_USERNAME --name suite-vivirdeia
```

Comandos útiles:

```bash
bunx wrangler secret list --name suite-vivirdeia     # nombres, sin valores
bunx wrangler secret delete <NOMBRE> --name suite-vivirdeia
```

Los secretos persisten entre despliegues y **no** se declaran en
`wrangler.ssr.jsonc`. Cambiar un secreto no requiere redeploy; el Worker lo lee
en la siguiente petición.

## Generar valores seguros

```bash
openssl rand -base64 32   # BETTER_AUTH_SECRET y SECRETS_KEY
openssl rand -hex 32      # alternativa para SECRETS_KEY
```

## Comprobar qué ve el Worker

`GET /api/health` expone solo el proveedor y el modelo, nunca claves:

```json
{
  "ok": true,
  "service": "suite-vivirdeia",
  "tools": 10,
  "ai": "radium",
  "model": "hal-2.0-preview",
  "ts": 0
}
```

Si `ai` sale `ollama` en producción, falta `AI_PROVIDER`.
