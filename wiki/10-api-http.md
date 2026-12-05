# 10 · API HTTP

Todos los endpoints viven bajo `src/pages/api/` y envuelven una app Hono. El
middleware aplica sesión salvo en las rutas públicas.

## Autenticación

- **Cookie de sesión** de Better Auth (`/api/auth/*`).
- Las rutas privadas sin sesión devuelven `401 {"error":"Unauthorized"}`.
- Las páginas privadas sin sesión redirigen a `/<idioma>/login`.

## Rutas públicas

| Método | Ruta                                     | Descripción                                          |
| :----- | :--------------------------------------- | :--------------------------------------------------- |
| `GET`  | `/api/health`                            | Estado del servicio, herramientas y proveedor de IA. |
| `ALL`  | `/api/auth/[...all]`                     | Better Auth (login, registro, sesión, OAuth…).       |
| `POST` | `/api/public/conversations`              | Abre o recupera la conversación del visitante.       |
| `GET`  | `/api/public/conversations/:id`          | Lee la conversación (el UUID es el token).           |
| `POST` | `/api/public/conversations/:id/messages` | Envía un mensaje y obtiene respuesta del bot.        |
| `POST` | `/api/public/conversations/:id/handoff`  | Deriva a una persona con nombre/email.               |
| `POST` | `/api/telegram`                          | Webhook de Telegram (mensajes entrantes).            |

### `POST /api/public/conversations`

```json
{
  "externalId": "uuid-o-id-local-1234",
  "name": "Ana",
  "email": "ana@example.com",
  "phone": "34600111222"
}
```

`externalId` es obligatorio (8–120 caracteres) y estable por visitante.
Respuesta:

```json
{
  "conversation": {
    "id": "uuid",
    "channel": "web",
    "status": "bot",
    "visitorName": "Ana",
    "visitorEmail": "ana@example.com",
    "handoffReason": null,
    "messages": [],
    "handoff": false
  }
}
```

Errores: `400` datos inválidos, `429 rate_limited`, `503` sin cuenta receptora.

### `POST /api/public/conversations/:id/messages`

```json
{
  "content": "¿Cuánto cuesta?",
  "locale": "es",
  "name": "Ana",
  "email": "ana@example.com",
  "requestHuman": false
}
```

`content` 1–4 000 caracteres. `locale` ∈ `es|ca|en|fr`. Si `requestHuman` es
`true`, deriva sin llamar al modelo. Errores: `404`, `429`, `500`.

### `POST /api/public/conversations/:id/handoff`

```json
{ "name": "Ana", "email": "ana@example.com", "reason": "visitor_request" }
```

Marca `waiting` y guarda el motivo. Devuelve la conversación completa.

### `POST /api/telegram`

Cuerpo de Telegram (una actualización por petición):

```json
{
  "update_id": 123,
  "message": {
    "message_id": 1,
    "from": { "id": 42, "first_name": "Ana", "username": "ana" },
    "chat": { "id": 42 },
    "text": "Hola"
  }
}
```

La app valida `X-Telegram-Bot-Api-Secret-Token` contra
`TELEGRAM_WEBHOOK_SECRET`, deduplica por `update_id`, responde y envía por la
Bot API. Devuelve `200` para evitar reintentos; `403` si el secreto no coincide
y `400` si el JSON está mal formado. Los mensajes se procesan con
`locale: "es"` por defecto.

## Rutas privadas

| Método                  | Ruta                          | Descripción                                     |
| :---------------------- | :---------------------------- | :---------------------------------------------- |
| `GET`                   | `/api/tools`                  | Catálogo (metadata + preguntas; nunca prompts). |
| `POST`                  | `/api/tools/:slug`            | Ejecuta una herramienta. Body `{ answers }`.    |
| `GET`                   | `/api/projects`               | Lista proyectos (`?tool=`, `?limit=`).          |
| `PATCH`                 | `/api/projects/:id`           | Renombra/edita un proyecto.                     |
| `DELETE`                | `/api/projects/:id`           | Elimina un proyecto.                            |
| `POST`                  | `/api/assistant`              | Chat del asistente interno.                     |
| `GET`                   | `/api/assistant/context`      | Archivos de contexto detectados.                |
| `POST`                  | `/api/assistant/context`      | Lee una URL y devuelve su estructura.           |
| `POST`                  | `/api/assistant/save`         | Guarda una respuesta como proyecto.             |
| `GET`                   | `/api/knowledge`              | Lista documentos.                               |
| `POST`                  | `/api/knowledge`              | Crea documento.                                 |
| `GET/PATCH/DELETE`      | `/api/knowledge/:id`          | Lee, actualiza o elimina.                       |
| `GET/POST/PATCH/DELETE` | `/api/crm/:table`             | CRM (`clients`, `contacts`, `campaigns`).       |
| `GET/POST`              | `/api/integrations/webhook`   | Lista/crea/edita/elimina webhooks.              |
| `POST`                  | `/api/events/emit`            | Emite un evento a los webhooks activos.         |
| `GET`                   | `/api/team/conversations`     | Lista conversaciones (`?status=`).              |
| `GET`                   | `/api/team/conversations/:id` | Detalle con mensajes.                           |
| `POST`                  | `/api/team/conversations/:id` | Acción `take`, `reply`, `close`, `reopen`.      |

### `POST /api/tools/:slug`

```json
{
  "answers": {
    "idea": "Una app de recetas",
    "tipo": "B2C"
  }
}
```

Respuesta: `{ slug, ok, result, markdown, projectId }` según la herramienta.
Se guarda automáticamente en `project` y `activity_log`.

### `POST /api/assistant`

```json
{
  "messages": [{ "role": "user", "content": "Rediseña esta landing" }],
  "url": "https://example.com",
  "useProjectContext": true,
  "useKnowledge": true,
  "page": { "path": "/projects", "title": "Proyectos" }
}
```

Respuesta:

```json
{
  "reply": "…markdown…",
  "meta": { "provider": "radium", "model": "hal-2.0-preview" },
  "context": {
    "project": {
      "used": true,
      "files": [{ "name": "AGENTS.md", "chars": 1234 }]
    },
    "site": {
      "used": true,
      "url": "…",
      "title": "…",
      "ok": true,
      "chars": 5000
    },
    "knowledge": {
      "used": true,
      "docs": [{ "title": "Precios", "score": 0.8 }]
    }
  }
}
```

### `POST /api/events/emit`

```json
{ "event": "project.created", "payload": { "id": "uuid" } }
```

Firma cada entrega con `X-Suite-Signature: sha256=…` (HMAC-SHA256 del cuerpo con
el secreto del webhook). Timeout de 8 s por receptor; un fallo no bloquea al
resto. Devuelve `{ delivered, failed, results }`.

### `POST /api/team/conversations/:id`

```json
{ "action": "reply", "content": "Hola, te ayudo." }
```

`action` ∈ `take|reply|close|reopen`. En Telegram, `reply` envía por la Bot API.
Errores: `400` respuesta vacía, `409` conversación cerrada, `404` no encontrada.

## Códigos de error comunes

| Código | Significado                                 |
| :----- | :------------------------------------------ |
| `400`  | JSON inválido o datos que no pasan Zod.     |
| `401`  | Sin sesión en ruta privada.                 |
| `403`  | Firma/verify token inválido.                |
| `404`  | Recurso inexistente o de otro dueño.        |
| `409`  | Conflicto de estado (conversación cerrada). |
| `429`  | Límite de mensajes por hora.                |
| `503`  | Ayuda no disponible (sin cuenta receptora). |
| `500`  | Error interno (revisa logs del Worker).     |
