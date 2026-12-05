# 06 · Ayuda pública y bandeja de equipo

## Visión general

Dos superficies comparten el mismo modelo de datos:

- **`/support`** — pública, sin sesión. El visitante habla con el asistente.
- **`/team`** — privada. El equipo ve y responde conversaciones web y de
  Telegram.

Estados de una conversación:

```text
bot ──(pide persona / el asistente duda / error)──► waiting
waiting ──(una persona la atiende)──► human
human ──(se cierra)──► closed
closed ──(se reabre)──► bot
```

- `bot`: responde el asistente.
- `waiting`: derivada; el bot ya no responde.
- `human`: una persona la ha tomado y responde desde `/team`.
- `closed`: solo lectura; se puede reabrir.

## Flujo del visitante web

1. El componente `SupportChat.vue` genera un `externalId` estable en
   `localStorage` y llama a `POST /api/public/conversations`.
2. `resolveSupportOwner` decide la cuenta receptora:
   - `SUPPORT_OWNER_EMAIL` si está definido y existe;
   - si no, la cuenta más antigua.
3. Cada mensaje va a
   `POST /api/public/conversations/:id/messages`.
4. Si el estado es `bot`:
   - se guarda el mensaje del usuario;
   - se recupera conocimiento público;
   - el modelo responde;
   - si `wantsHuman` o `looksUncertain`, se pasa a `waiting`.
5. Si el estado es `waiting` o `human`, el mensaje solo se guarda; el bot no
   responde.
6. El frontend hace polling de
   `GET /api/public/conversations/:id` para ver respuestas humanas.

### Derivación manual

El botón **Hablar con una persona** llama a
`POST /api/public/conversations/:id/handoff` con nombre/email opcionales. Marca
la conversación como `waiting` y guarda el motivo (`visitor_request`).

## Flujo de Telegram

`POST /api/telegram` recibe el webhook de Telegram:

1. Verifica `X-Telegram-Bot-Api-Secret-Token` con `TELEGRAM_WEBHOOK_SECRET`.
2. Deduplica por `update_id` (Telegram reintenta si tarda).
3. Extrae mensajes de texto (`parseTelegramUpdates`); `/start` se trata como
   saludo y el resto de comandos se ignoran.
4. Localiza o crea la conversación por `chat_id` (`channel = "telegram"`,
   `external_id` = `chat_id`).
5. Responde con el mismo flujo que la web.
6. Envía la respuesta nueva por la Bot API (`sendTelegramText`).

Sin `TELEGRAM_BOT_TOKEN`, no se envía nada: la conversación y los mensajes
quedan guardados para que el equipo responda desde `/team` (modo
solo-historial).

## Bandeja `/team`

`TeamInbox.vue` + `src/pages/api/team/conversations/*`:

- Lista con filtros por estado: todas, `waiting`, `human`, `closed`, `bot`.
- Vista de conversación con historial completo (hasta 300 mensajes).
- Acciones:
  - **Atender** (`take`) → `human`.
  - **Responder** (`reply`) → guarda rol `human`; si el canal es Telegram,
    envía por la Bot API.
  - **Cerrar** (`close`) → `closed`.
  - **Reabrir** (`reopen`) → `bot`.
- Solo accesible para la cuenta receptora (`resolveSupportOwner`) o, si no hay
  dueño configurado, para el usuario con sesión.

## Reglas y límites

| Regla                           | Valor                       |
| :------------------------------ | :-------------------------- |
| Longitud máxima de mensaje      | 4 000 caracteres            |
| Límite por conversación         | 30 mensajes de usuario/hora |
| Historial enviado al modelo     | 10 mensajes                 |
| Historial visible en la bandeja | 300 mensajes                |
| Token de conversación web       | UUID (`externalId`)         |

El UUID de la conversación actúa como token: quien lo conoce puede leer y
escribir en esa conversación. No lo publiques.

## Datos del visitante

- Web: nombre/email opcionales (se piden al derivar).
- Telegram: `chat_id`, nombre y `@usuario` (si existe).
- La conversación guarda `handoff_reason` para auditoría.

## Polling y tiempo real

No hay WebSocket. El chat público consulta el estado cada pocos segundos
mientras la pestaña está abierta. Para producción con mucho tráfico, considera
SSE o un Durable Object; el modelo de datos no cambiaría.

## Limpieza de pruebas

Antes de publicar, elimina conversaciones de prueba:

```bash
bun --env-file=.env - <<'EOF'
import { neon } from "@neondatabase/serverless";
const sql = neon(process.env.DATABASE_URL);
await sql`delete from conversation where external_id like 'dev-%' or external_id like 'smoke-%' or external_id like 'prod-%'`;
console.log("ok");
EOF
```

Los mensajes se borran en cascada (`ON DELETE CASCADE`).

## Relación con la base de conocimiento

- La ayuda pública **solo** usa documentos `public`.
- El asistente interno usa `private` y `public`.
- Si no hay documentos públicos, el prompt indica que no hay base y el
  asistente deriva con más facilidad.
