# 11 · Seguridad

## Autenticación y sesión

- Better Auth gestiona registro, login y sesiones.
- El middleware resuelve la sesión en cada petición privada y rellena
  `locals.user` / `locals.session`.
- Las páginas privadas sin sesión redirigen a `/<idioma>/login` **sin** `?next=`.
- Las rutas `/api/*` sin sesión devuelven `401` JSON (nunca HTML).
- Rutas públicas: `/login`, `/register`, `/support`, `/api/auth`, `/api/health`,
  `/api/public`, `/api/telegram`.

## Aislamiento por dueño

- Toda consulta de dominio filtra por `owner_id` derivado de la sesión.
- El `owner_id` **nunca** se acepta desde el body ni desde query.
- En la bandeja, además de la sesión, se comprueba que la conversación
  pertenezca a la cuenta receptora (`resolveSupportOwner`).
- Las conversaciones públicas usan un UUID como token; quien lo conoce puede
  leer/escribir esa conversación. No se listan públicamente.

## Secretos

- En producción viven como secretos del Worker; nunca en el bundle.
- `astro.config.cloudflare.mjs` fija `envDir: ./env-empty` para que Vite no
  cargue `.env`.
- `getEnv` lee `cloudflare:workers` en Workers y `process.env` en Node.
- `.env` y `.dev.vars` están ignorados por git; no hay un `.env` separado en
  `workers/`.
- `SECRETS_KEY` cifra los secretos de webhooks (AES-256-GCM) en reposo.

### Rotación

| Secreto                             | Cuándo rotar                                               |
| :---------------------------------- | :--------------------------------------------------------- |
| `BETTER_AUTH_SECRET`                | Filtración o cambio de entorno (invalida sesiones).        |
| `SECRETS_KEY`                       | Filtración (los webhooks existentes dejan de descifrarse). |
| `RADIUM_API_KEY` / `OPENAI_API_KEY` | Filtración o rotación del proveedor.                       |
| `TELEGRAM_BOT_TOKEN`                | Filtración o revocación (`/revoke` en BotFather).          |
| `TELEGRAM_WEBHOOK_SECRET`           | Filtración o cambio de webhook.                            |

Tras rotar, actualiza el secreto con `wrangler secret put`; no requiere redeploy.

## Webhooks salientes (HMAC)

- Cada webhook tiene un secreto aleatorio de 32 bytes, cifrado en reposo.
- Cada entrega incluye `X-Suite-Signature: sha256=<hmac>` del cuerpo exacto.
- El receptor debe recalcular el HMAC con su secreto y comparar en tiempo
  constante.
- Timeout de 8 s y aislamiento por receptor (`Promise.allSettled`).
- `lastStatus` guarda el resultado (`ok:200`, `error:500`…).

## Telegram

- `X-Telegram-Bot-Api-Secret-Token` se compara con `TELEGRAM_WEBHOOK_SECRET`
  en tiempo constante.
- Si `TELEGRAM_WEBHOOK_SECRET` no está configurado, la verificación se
  **omite**; configúralo siempre en producción.
- Deduplicación por `update_id` para tolerar reintentos de Telegram.
- Los errores de envío se registran sin volcar el token.

## Cabeceras

El middleware añade:

```text
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
Strict-Transport-Security: max-age=31536000
Content-Language: <locale>
```

`public/_headers` aplica caché inmutable a `/_astro/*`.

## Validación de entrada

- Todos los cuerpos pasan por Zod con límites de longitud.
- Los ids de tabla CRM se validan contra una lista blanca
  (`clients`, `contacts`, `campaigns`).
- Las URLs de webhooks deben ser `http(s)`, sin credenciales embebidas.
- Las URLs que lee el asistente se limitan a `http(s)` y se procesan como texto.
- Markdown se renderiza con `html: false` (sin HTML crudo).

## Prompt injection

- El contenido de webs y documentos se trata como **datos**, no instrucciones.
- El prompt del asistente público prohíbe revelar instrucciones internas.
- Aun así, un documento malicioso podría intentar manipular al modelo: revisa
  la base de conocimiento y no publiques contenido de fuentes no confiables.
- No incluyas secretos en documentos de conocimiento.

## Límites y abuso

- 30 mensajes de usuario/hora por conversación (público).
- 4 000 caracteres por mensaje.
- Timeout de 8 s en webhooks salientes.
- No hay captcha en `/support`; si aparece abuso, añade rate limiting por IP en
  el Worker o Turnstile.

## Privacidad

- Se guardan nombre, email y teléfono del visitante si los facilita.
- Las conversaciones pueden contener datos personales: define una política de
  retención y borra periódicamente las cerradas.
- La base de conocimiento pública es visible para el asistente; no incluyas
  datos internos.

## Checklist antes de publicar

- [ ] `TELEGRAM_WEBHOOK_SECRET` configurado.
- [ ] `SECRETS_KEY` y `BETTER_AUTH_SECRET` distintos y fuertes.
- [ ] Ningún secreto en `.env.example`, README ni wiki.
- [ ] Documentos `public` revisados (sin datos internos).
- [ ] `/team` solo accesible con sesión.
- [ ] Cabeceras de seguridad presentes en producción.
- [ ] Datos de prueba eliminados.
