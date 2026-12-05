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

- `POST /api/telegram` recibe una actualización (un mensaje por petición).
- Valida `X-Telegram-Bot-Api-Secret-Token` contra `TELEGRAM_WEBHOOK_SECRET`.
- Ignora comandos distintos de `/start`; `/start` se trata como un saludo.
- Deduplica por `update_id` (Telegram reintenta si no recibe `200`).
- Responde con `sendMessage` partiendo textos de más de 4 096 caracteres.

## 7. Limitaciones

- Los mensajes se envían en **texto plano** (sin `parse_mode`): el Markdown del
  asistente se muestra tal cual. Es intencional para evitar errores `400` por
  formato inválido.
- Telegram limita cada mensaje a **4 096 caracteres**; la app los divide.
- El bot solo recibe mensajes de usuarios que le hayan escrito (Telegram no
  permite iniciar conversaciones a bots).
- No hay ventana de 24 h ni plantillas: puedes responder cuando quieras.

## 8. Troubleshooting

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
