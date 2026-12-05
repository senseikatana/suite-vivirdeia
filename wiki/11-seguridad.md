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
- La bandeja `/team` exige sesión **y** autorización: el usuario debe ser el
  dueño de los datos (`SUPPORT_OWNER_EMAIL` o la cuenta más antigua) o figurar
  en `SUPPORT_AGENT_EMAILS` (lista separada por comas). Cualquier otra cuenta
  registrada recibe `403` en `/api/team/*` y es redirigida fuera de `/team`.
- `resolveSupportOwner` se usa solo para **propiedad de los datos** (qué
  `owner_id` se lista y se asigna), no para identificar al usuario de la
  sesión ni para autorizar por sí solo.
- Además, la conversación concreta debe pertenecer a ese `owner_id`; si no,
  `404`.
- Las conversaciones públicas usan un UUID como token; quien lo conoce puede
  leer/escribir esa conversación. No se listan públicamente.

## Secretos

- En producción viven como secretos del Worker; nunca en el bundle.
- `astro.config.cloudflare.mjs` fija `envDir: false` para que Vite no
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
El procedimiento detallado, incluido el orden seguro para `SECRETS_KEY`, está en
[`SECURITY.md`](../SECURITY.md#rotación-de-secretos).

## Secretos, fugas y variables de entorno

### Política

- **Local:** un único `.env` en la raíz con permisos `600`; se crea desde
  `.env.example` (solo placeholders) y nunca se versiona ni se comparte.
- **Producción:** Cloudflare Secrets del Worker. No se declaran en
  `wrangler.ssr.jsonc` ni se incrustan en el bundle.
- `.dev.vars`, `.dev.vars.*`, `*.pem`, `*.key`, `*.p12`, `*.pfx` y `secrets/`
  están ignorados por git.
- Si un secreto sale del entorno de confianza, se rota; no se espera a
  confirmar el alcance.

### Fuga en git: no la hubo

El informe externo _Security Check_ (38/100) indicaba "secretos en el
repositorio". Es un **falso positivo**: el escáner leyó el `.env` local, que
está ignorado. Comprobado el 2026-12-05:

- `.env` ignorado (`git check-ignore`), no trackeado y con permisos `600`.
- Sin `.dev.vars` ni material criptográfico versionado; solo `.env.example`.
- Los valores de `DATABASE_URL`, `BETTER_AUTH_SECRET`, `SECRETS_KEY`,
  `RADIUM_API_KEY`, `TELEGRAM_BOT_TOKEN` y `TELEGRAM_WEBHOOK_SECRET` tienen
  **0 apariciones** en `git log --all -S` y en `git grep` sobre todo el
  historial.
- GitHub Secret Scanning: `0` alertas.

Los comandos reproducibles (sin imprimir valores) están en
[`SECURITY.md`](../SECURITY.md#evidencia-no-hubo-fuga-en-git).

El informe también contiene inexactitudes: el dominio es
`suite.senseikatana.com` (no `senseikana.com`), **sí** hay verificación de
webhooks (HMAC-SHA256 y `X-Telegram-Bot-Api-Secret-Token`) y **no** existe una
API pública con tokens de larga duración: las conversaciones usan un UUID
anónimo como capacidad.

### Escaneo y auditoría

| Capa       | Herramienta                         | Comportamiento                                                     |
| :--------- | :---------------------------------- | :----------------------------------------------------------------- |
| CI         | GitGuardian (`GITGUARDIAN_API_KEY`) | Escanea push/PR; se omite si falta la clave.                       |
| Pre-commit | `ggshield secret scan pre-commit`   | Si hay `auth login` o `GITGUARDIAN_API_KEY`; si no, avisa y sigue. |
| Manual     | `gitleaks`                          | Escanea el historial con `.gitleaks.toml`; no necesita clave.      |
| Manual     | `bun run security:scan`             | `.env`, ficheros sensibles, ggshield/gitleaks y auditoría.         |
| Runtime    | `bun audit --production`            | Puerta de CVEs de producción; hoy también dev está limpio.         |

```bash
bun run security:scan
bun audit --production
bun audit                 # incluye devDependencies; hoy 0 vulnerabilidades
```

`security:scan` solo reporta `fichero:línea`, nunca el valor. Los falsos
positivos conocidos están excluidos por ruta y con justificación en
[`.gitguardian.yaml`](../.gitguardian.yaml) y [`.gitleaks.toml`](../.gitleaks.toml):
el placeholder de [`03-variables-de-entorno.md`](./03-variables-de-entorno.md),
el vector de prueba en `workers/test/crypto.test.ts` y el antiguo
`workers/.dev.vars.example` (valor tipo “cambia…bytes”, no era una credencial
real; el fichero ya no está en HEAD, pero sigue en el historial público).

Herramientas instaladas en local: `pipx` + `ggshield` 1.57 y `gitleaks` (Go).
Para autenticar `ggshield`, lo más simple es:

```bash
ggshield auth login          # abre el navegador y guarda el token
```

También puedes crear un token manual en
<https://dashboard.gitguardian.com/api/personal-access-tokens> (scope `scan`) y
usar `ggshield auth login --method token` o `export GITGUARDIAN_API_KEY`. Para
CI, usa preferentemente una **service account** en
<https://dashboard.gitguardian.com/api/service-accounts> y guárdala como
`GITGUARDIAN_API_KEY` en GitHub Secrets:

```bash
gh secret set GITGUARDIAN_API_KEY --repo senseikatana/suite-vivirdeia
```

Sin autenticación, el hook omite ggshield y el escaneo sigue con `gitleaks`.

### Automatizar incidentes

`ggshield` detecta, pero no cierra incidentes. Para listar y resolverlos:

```bash
export GITGUARDIAN_INCIDENTS_TOKEN="..."   # PAT con incidents:read/write

# Listar (dry-run por defecto)
bun run security:incidents -- --repo senseikatana/suite-vivirdeia

# Ignorar el placeholder histórico
bun run security:incidents -- \
  --repo senseikatana/suite-vivirdeia \
  --file workers/.dev.vars.example \
  --ignore false_positive --apply

# Resolver un secreto ya rotado
bun run security:incidents -- --incident 12345 --resolve --apply
```

Sin `--apply` no se modifica nada. El script nunca imprime valores de secretos.
El token de `ggshield auth login` no tiene scopes de incidentes; usa un PAT
aparte solo para esta automatización.

### Rotación

La tabla de la sección anterior indica cuándo rotar. Para activar GitGuardian y
ver el checklist completo, consulta [`SECURITY.md`](../SECURITY.md).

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
- **Fail-closed:** si `TELEGRAM_WEBHOOK_SECRET` no está configurado, o la
  cabecera falta o no coincide, el webhook responde `403`. Nunca se acepta por
  omisión. Configúralo siempre, también en producción y en local.
- El cuerpo del webhook se limita a ~1 MB y a 100 updates por petición
  (`413` si se supera), para acotar memoria y CPU.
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
- [ ] `/team` solo accesible con sesión y autorización (`SUPPORT_AGENT_EMAILS`
      o el dueño de los datos).
- [ ] Cabeceras de seguridad presentes en producción.
- [ ] Datos de prueba eliminados.
