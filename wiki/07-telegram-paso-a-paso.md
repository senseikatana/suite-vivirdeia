# 07 · Telegram paso a paso

Guía para conectar un bot de **Telegram** (BotFather) con la ayuda pública de la
Suite. Es más sencillo que WhatsApp: no hay verificación de negocio ni ventanas
de 24 h; solo un token y un webhook.

> La app usa la **Telegram Bot API** (`https://api.telegram.org`) y el webhook
> `https://suite.senseikatana.com/api/telegram`.
> Sin `TELEGRAM_BOT_TOKEN`, el canal queda en modo solo-historial.

## 0. Qué necesitas

- Una cuenta de Telegram.
- Acceso a la consola del Worker (`wrangler`).
- Dominio con HTTPS válido (ya lo tienes: `suite.senseikatana.com`).

## 1. Crear el bot con BotFather

1. Abre Telegram y busca **@BotFather** (verificado).
2. Envía `/newbot`.
3. Nombre visible (p. ej. `Mi Suite`).
4. Usuario del bot: debe terminar en `bot` (p. ej. `MiSuiteBot`).
5. BotFather responde con el **token**, con forma
   `123456789:AAH...`. Ese es `TELEGRAM_BOT_TOKEN`.

> Guarda el token como secreto. Si se filtra, usa `/revoke` en BotFather y
> genera uno nuevo.

## 2. Elegir el secreto del webhook

Telegram puede enviar un header `X-Telegram-Bot-Api-Secret-Token` en cada
petición. Es una cadena que **tú inventas** y que se configura al registrar el
webhook.

```bash
openssl rand -hex 24
```

Guarda la salida como `TELEGRAM_WEBHOOK_SECRET`.

> **Fail-closed:** sin `TELEGRAM_WEBHOOK_SECRET` el webhook responde `403` y no
> procesa ningún update. No hay modo «sin verificación»; configúralo también en
> local. Si falta o no coincide con el `secret_token` del webhook, Telegram
> recibirá `403`.

## 3. Guardar los secretos en Cloudflare

Desde la raíz del repo:

```bash
bunx wrangler secret put TELEGRAM_BOT_TOKEN       --name suite-vivirdeia
bunx wrangler secret put TELEGRAM_WEBHOOK_SECRET  --name suite-vivirdeia
# Usuario público (sin @) para el botón de /support.
bunx wrangler secret put TELEGRAM_PUBLIC_USERNAME --name suite-vivirdeia

bunx wrangler secret list --name suite-vivirdeia  # comprobar nombres
```

No requiere redeploy: el Worker lee los secretos en la siguiente petición.

## 4. Registrar el webhook

Sustituye `<TOKEN>` y `<SECRET>` por tus valores:

```bash
curl -s "https://api.telegram.org/bot<TOKEN>/setWebhook" \
  -H 'content-type: application/json' \
  -d '{
    "url": "https://suite.senseikatana.com/api/telegram",
    "secret_token": "<SECRET>",
    "allowed_updates": ["message"]
  }'
```

Respuesta esperada: `{"ok":true,"result":true,"description":"Webhook was set"}`.

Comprobar el estado:

```bash
curl -s "https://api.telegram.org/bot<TOKEN>/getWebhookInfo"
```

Debe mostrar la `url` correcta y `pending_update_count: 0`.

> Importante: `allowed_updates` debe incluir **`message`**. Si falta, Telegram no
> entrega los mensajes al webhook.

## 5. Probar

1. Abre el bot en Telegram (`https://t.me/<usuario>`) y pulsa **Start** o envía
   un mensaje.
2. Mira los logs:

```bash
bunx wrangler tail suite-vivirdeia
```

3. En `/team` debe aparecer la conversación con canal **Telegram**.
4. Responde desde `/team` y el mensaje sale por la Bot API.

Si el bot pide persona o el asistente no sabe responder, la conversación pasa a
`waiting` y aparece en la bandeja.

## 6. Cómo funciona por dentro

1. `POST /api/telegram` valida `X-Telegram-Bot-Api-Secret-Token` contra
   `TELEGRAM_WEBHOOK_SECRET` (fail-closed: sin secreto o sin cabecera → `403`),
   limita el cuerpo a ~1 MB y a 100 updates (`413` si se supera) y parsea el
   update.
2. Resuelve el dueño de la conversación (`SUPPORT_OWNER_EMAIL` o la cuenta más
   antigua) y construye un payload con `owner_id` **de la resolución**, nunca
   del body.
3. Resuelve el **Agent por chat**:

   ```ts
   const agent = await getAgentByName(env.TELEGRAM_AGENT, `tg:${chatId}`);
   await agent.ingest(payload);
   ```

4. `ingest()` deduplica por `update_id` en el SQLite del Durable Object y
   encola el turno con `this.queue("processUpdate", payload, { retry })`.
   Responde en cuanto el update queda persistido; el webhook devuelve `200`.
5. `processUpdate()` ejecuta el asistente y guarda el turno en Neon
   (`handleTelegramMessage`), y envía la respuesta con
   `sendTelegramTextStrict` envuelto en `this.retry()` (solo red, `429` y
   `5xx`).
6. Si el envío o Neon fallan, la cola reintenta. Los reintentos son
   idempotentes: si el mensaje del usuario ya está persistido se reanuda sin
   duplicarlo, y si la respuesta ya existe solo se reenvía
   (`planTelegramRetry`).

### Qué guarda el Agent

| Dato                               | Dónde     | Para qué                                            |
| :--------------------------------- | :-------- | :-------------------------------------------------- |
| `update_id` procesados             | DO SQLite | Deduplicación durable entre reinicios/deploys.      |
| Intentos y estado del update       | DO SQLite | Diagnóstico y reintentos de la cola.                |
| `chatId`, `ownerId`, contadores    | DO state  | Memoria del chat y handoff.                         |
| Último mensaje (extracto) y fechas | DO state  | Diagnóstico rápido sin consultar Neon.              |
| Historial y mensajes               | Neon      | Fuente de verdad compartida con `/support`/`/team`. |

No se duplica el historial en el DO: `/team` responde desde Neon y una persona
puede escribir en cualquier momento, así que dos copias se desincronizarían.

### Binding y migración

`wrangler.ssr.jsonc`:

```jsonc
"durable_objects": {
  "bindings": [{ "name": "TELEGRAM_AGENT", "class_name": "TelegramAgent" }],
},
"migrations": [{ "tag": "v1", "new_sqlite_classes": ["TelegramAgent"] }],
```

`src/worker-entry.ts` envuelve el entrypoint SSR de Astro y exporta la clase;
sin ese export, `wrangler` falla con _Namespace not found_. El entrypoint por
defecto del adaptador no puede exportar clases extra, por eso se usa `main`.

## 7. Probar en local

- **`bun run dev`** (adaptador Node): no hay Durable Objects. El webhook usa el
  camino de respaldo y procesa en línea, sin deduplicación durable. Sirve para
  probar el flujo, no el Agent.
- **Wrangler local** (Durable Objects reales):

  ```bash
  bun run build:worker
  cp .env dist-worker/server/.dev.vars   # wrangler lee los secretos locales
  bunx wrangler dev --config dist-worker/server/wrangler.json --local
  ```

  El build imprime `durable_objects` y `migrations` en
  `dist-worker/server/wrangler.json`, y `grep TelegramAgent
dist-worker/server/entry.mjs` confirma el export.

- **Prueba de deduplicación sin Neon**: el `ingest()` del Agent solo toca su
  SQLite. Un Worker mínimo que llame dos veces a
  `getAgentByName(env.TELEGRAM_AGENT, "tg:42").ingest(...)` responde
  `{accepted:true}` y luego `{accepted:false, reason:"duplicate"}`; el turno
  encolado fallará después si no hay `DATABASE_URL`, lo que demuestra el
  reintento de la cola.
- **Tests unitarios**: `bun test` cubre parseo, verificación del secreto,
  transiciones de estado, plan de reintentos y errores de envío. `bun test` no
  puede instanciar Durable Objects (corre en Node), así que la integración del
  DO se valida con `wrangler dev` o en producción.

## 8. Limitaciones

- Los mensajes se envían en **texto plano** (sin `parse_mode`): el Markdown del
  asistente se muestra tal cual. Es intencional para evitar errores `400` por
  formato inválido.
- Telegram limita cada mensaje a **4 096 caracteres**; la app los divide.
- El bot solo recibe mensajes de usuarios que le hayan escrito (Telegram no
  permite iniciar conversaciones a bots).
- No hay ventana de 24 h ni plantillas: puedes responder cuando quieras.
- **Cola sin dead-letter**: tras 3 intentos el update sale de la cola. El
  error queda en el estado del Agent (`lastError`) y en los logs; si el fallo
  persiste, el visitante debe reenviar el mensaje.
- **Deduplicación acotada**: se conservan los últimos 500 `update_id` por chat.
  Cubre de sobra los reintentos de Telegram, pero no es un histórico eterno.
- **Entrega at-least-once**: si la red se corta justo después de que Telegram
  acepte un mensaje, un reintento podría duplicar el envío. Es el compromiso
  habitual de la Bot API, que no acepta claves de idempotencia.
- **Orden por chat**: la cola es FIFO dentro de cada chat. Un turno lento de IA
  retrasa los mensajes siguientes de ese chat, no los de otros.

## 9. Troubleshooting

| Síntoma                                       | Causa / solución                                                                                            |
| :-------------------------------------------- | :---------------------------------------------------------------------------------------------------------- |
| `getWebhookInfo` muestra `last_error_message` | URL mal escrita o Worker caído. Revisa `wrangler tail`.                                                     |
| `403 forbidden` en `/api/telegram`            | `TELEGRAM_WEBHOOK_SECRET` distinto del `secret_token` del webhook. Vuelve a registrar el webhook.           |
| No llegan mensajes                            | Falta `message` en `allowed_updates`, o el webhook no está registrado.                                      |
| `409 Conflict` al usar `getUpdates`           | Hay un webhook activo. Con webhook no se usa `getUpdates`; usa `deleteWebhook` si quieres volver a polling. |
| El bot no responde                            | Falta `TELEGRAM_BOT_TOKEN` (modo solo-historial) o no hay cuenta receptora (`SUPPORT_OWNER_EMAIL`).         |
| El texto se corta                             | Mensaje > 4 096 caracteres; la app los divide, pero revisa los logs si falla un trozo.                      |

## Enlaces

- BotFather: <https://t.me/BotFather>
- Telegram Bot API: <https://core.telegram.org/bots/api>
- `setWebhook`: <https://core.telegram.org/bots/api#setwebhook>
- `sendMessage`: <https://core.telegram.org/bots/api#sendmessage>
