# Seguridad

Este documento describe el modelo de seguridad de **Mi Suite**
(`senseikatana/suite-vivirdeia`), la política de secretos y el procedimiento para
reportar vulnerabilidades. La documentación operativa de sesión, aislamiento por
`owner_id`, cifrado y cabeceras vive en
[`wiki/11-seguridad.md`](./wiki/11-seguridad.md).

- **Producción:** <https://suite.senseikatana.com> (Cloudflare Workers, SSR).
- **Alcance:** código de la aplicación, Worker desplegado, scripts de
  endurecimiento y documentación de este repositorio.
- **Fuera de alcance:** infraestructura de Cloudflare, Neon, GitHub y
  proveedores de IA (se rigen por sus propios programas de seguridad).

> **Convención de este documento.** Lo marcado como **confirmado** se comprobó
> con la evidencia indicada. Lo marcado como **recomendación** es una mejora
> propuesta, no un cambio ya aplicado.

## Resumen ejecutivo

1. **No hubo fuga de secretos en git.** El informe externo _Security Check_
   (38/100) afirmaba lo contrario, pero era un **falso positivo**: el escáner
   leyó el `.env` local, que está ignorado por git y nunca se versionó. Los seis
   secretos principales tienen **0 apariciones** en todo el historial y GitHub
   Secret Scanning no registra alertas.
2. **El `.env` local está contenido:** permisos `600`, ignorado por
   `.gitignore` y sin seguimiento en el índice. No hay `.dev.vars` ni material
   criptográfico versionado.
3. **La rama `security-hardening` añade defensas en profundidad:** escaneo de
   secretos en CI y en el hook de pre-commit, auditoría de dependencias de
   runtime como puerta y `.gitignore` ampliado para claves y certificados.
4. **No hay vulnerabilidades en dependencias de producción.** Queda **1 CVE
   moderada de desarrollo** (`esbuild 0.18.20`) que no llega al Worker
   desplegado.
5. **No es necesario rotar secretos por una fuga en git**, porque no la hubo.
   Sí hay que rotarlos si el `.env`, los logs de una sesión o una copia de
   seguridad se han compartido fuera del entorno de confianza.

### Corrección del informe externo

| Afirmación del informe                      | Estado real (**confirmado**)                                                                                                                                                                                                                |
| :------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| "Secretos en el repositorio"                | **Falso positivo.** El escáner recorrió el árbol de trabajo e incluyó el `.env` local ignorado. Ni el índice ni el historial contienen esos valores.                                                                                        |
| Dominio incorrecto (`suite.senseikana.com`) | El dominio real es `suite.senseikatana.com`.                                                                                                                                                                                                |
| "Sin verificación de webhooks"              | **Incorrecto.** Los webhooks salientes se firman con HMAC-SHA256 y se verifican en tiempo constante (`workers/src/lib/crypto.ts`). Telegram valida `X-Telegram-Bot-Api-Secret-Token` (`src/Features/Support/Adapters/Telegram/Updates.ts`). |
| "API pública con tokens de larga duración"  | **No existe tal API.** Las conversaciones públicas usan un UUID aleatorio (`crypto.randomUUID()`) como capacidad; las sesiones las gestiona Better Auth. No hay tokens de API propios.                                                      |

Los dos falsos positivos internos conocidos están excluidos por ruta en
[`.gitguardian.yaml`](./.gitguardian.yaml) con su justificación:

- `wiki/03-variables-de-entorno.md`: placeholder didáctico de cadena de conexión
  de Neon.
- `workers/test/crypto.test.ts`: texto plano ficticio usado como vector de
  prueba del cifrado AES-256-GCM.

## Evidencia: no hubo fuga en git

Comandos reproducibles. **Ninguno imprime valores de secretos**: el bucle lee el
`.env` local y solo reporta conteos. Ejecútalos en el checkout principal, donde
existe el `.env` (en un `git worktree` no está presente y el escaneo omite esa
comprobación).

```bash
# 1. El .env está ignorado, no trackeado y con permisos 600.
git check-ignore -v .env
git ls-files --error-unmatch .env   # debe fallar: no está versionado
stat -c '%a' .env                   # GNU/Linux -> 600
# macOS: stat -f '%Lp' .env

# 2. No hay ficheros sensibles versionados (se espera solo .env.example).
git ls-files \
  | grep -Ei '(^|/)\.env($|\.)|(^|/)\.dev\.vars($|\.)|\.(pem|key|p12|pfx)$|(^|/)secrets/'

# 3. Los valores del .env no aparecen en ningún commit ni fichero del historial.
for key in DATABASE_URL BETTER_AUTH_SECRET SECRETS_KEY \
           RADIUM_API_KEY TELEGRAM_BOT_TOKEN TELEGRAM_WEBHOOK_SECRET; do
  value=$(grep -E "^${key}=" .env | head -1 | cut -d= -f2-)
  [ -z "$value" ] && continue
  printf '%s log=%s ficheros=%s\n' "$key" \
    "$(git log --all -S "$value" --oneline | wc -l)" \
    "$(git grep -F -l "$value" $(git rev-list --all) -- 2>/dev/null | wc -l)"
done

# 4. Sin alertas en GitHub Secret Scanning (0 = sin alertas).
gh api repos/senseikatana/suite-vivirdeia/secret-scanning/alerts --jq 'length'
```

Resultado comprobado el **2026-12-05** sobre la rama `security-hardening`:

| Comprobación                                  | Resultado                                |
| :-------------------------------------------- | :--------------------------------------- |
| `.env` ignorado                               | Sí (`.gitignore:16`)                     |
| `.env` versionado                             | No                                       |
| Permisos de `.env`                            | `600`                                    |
| Ficheros sensibles versionados                | Ninguno; solo se versiona `.env.example` |
| Apariciones de los 6 secretos en el historial | `0` en `git log -S` y `0` en `git grep`  |
| Alertas de GitHub Secret Scanning             | `0` (`[]`)                               |
| `bun audit --production`                      | Sin vulnerabilidades                     |
| `bun audit` (incluye dev)                     | Sin vulnerabilidades                     |
| `gitleaks` (historial)                        | Sin secretos reales                      |

> El hook de pre-commit y el CI repiten estas comprobaciones de forma
> automática. Si alguna falla, el commit o el job se bloquean.

## Política de secretos

### Producción (Cloudflare Worker)

- Los secretos viven como **Cloudflare Secrets** del Worker `suite-vivirdeia`.
  Se cargan con `wrangler secret put <NOMBRE> --name suite-vivirdeia` y
  persisten entre despliegues.
- **Nunca** se declaran en `wrangler.ssr.jsonc`, en `package.json`, en el
  bundle ni en el repositorio.
- `getEnv` lee el binding `env` de `cloudflare:workers` en Workers y
  `process.env` en local. El build de Cloudflare fija `envDir: false`
  para que Vite **no** cargue el `.env`.
- Para listar nombres sin valores:
  `bunx wrangler secret list --name suite-vivirdeia`.

### Local

- Un único `.env` en la raíz, con permisos `600`. Se crea con
  `cp .env.example .env` y se rellena a mano.
- `.env` está ignorado por `.gitignore`. **Nunca** lo commitees, lo adjuntes a
  un issue ni lo pegues en un chat o en los logs de una sesión.
- `.env.example` solo contiene **placeholders vacíos** y comentarios; se
  versiona y no debe incluir valores reales.
- `.dev.vars`, `.dev.vars.*`, `*.pem`, `*.key`, `*.p12`, `*.pfx` y `secrets/`
  están ignorados. Las plantillas `*.example` sí se versionan.

### Reglas de manejo

1. No escribas secretos en código, tests, documentación ni mensajes de error.
   La app registra fallos sin volcar tokens.
2. No pases secretos por URL ni por query string.
3. No reutilices el mismo valor entre entornos ni entre servicios.
4. Genera valores con `openssl rand -base64 32` (32 bytes de entropía).
5. Si un secreto se expone fuera del entorno de confianza, **rótalo**; no
   esperes a confirmar el alcance.

## GitGuardian y escaneo de secretos

### Qué añade

[GitGuardian](https://www.gitguardian.com/) detecta credenciales con forma de
secreto (claves de nube, tokens de GitHub, claves privadas, etc.) mediante
`ggshield`. Se usa en tres capas:

| Capa           | Fichero                          | Comportamiento                                                                     |
| :------------- | :------------------------------- | :--------------------------------------------------------------------------------- |
| CI (GitHub)    | `.github/workflows/security.yml` | Escanea el push/PR con historial completo. Se **omite** si falta la API key.       |
| Hook local     | `.husky/pre-commit`              | Escanea si hay autenticación (`auth login` o `GITGUARDIAN_API_KEY`); si no, avisa. |
| Escaneo manual | `scripts/security-scan.sh`       | Ejecuta `ggshield`/`gitleaks` si existen y aplica comprobaciones propias.          |

### Activar en CI

1. Crea una cuenta o inicia sesión en
   <https://dashboard.gitguardian.com/auth/login>.
2. Crea el token en **Dashboard → API**:
   - **Service account** (recomendado para CI):
     <https://dashboard.gitguardian.com/api/service-accounts>. Es un token de
     máquina, independiente de tu usuario.
   - **Personal access token** (alternativa):
     <https://dashboard.gitguardian.com/api/personal-access-tokens>.
   - Scope mínimo: **`scan`**. Copia el token una sola vez.
3. En GitHub: **Settings → Secrets and variables → Actions → New repository
   secret**, nombre `GITGUARDIAN_API_KEY`.
   También puedes hacerlo desde la terminal:

   ```bash
   gh secret set GITGUARDIAN_API_KEY --repo senseikatana/suite-vivirdeia
   ```

   El comando pide el valor de forma interactiva; no lo pases por el chat ni lo
   escribas en el repositorio.

4. El job `GitGuardian secret scan` se activa en el siguiente push/PR. Sin la
   clave, el paso se marca como omitido y el job no falla.

### Activar en local

La forma recomendada es dejar que `ggshield` cree y guarde el token por ti:

```bash
# Instalación aislada
python3 -m pip install --user pipx
pipx install ggshield

# Login interactivo: abre el navegador y guarda el token automáticamente
ggshield auth login

# Alternativa sin navegador (SSH, contenedor): muestra URL + código
ggshield auth login --method oob
```

Si prefieres crear el token a mano, hazlo en
<https://dashboard.gitguardian.com/api/personal-access-tokens> (scope `scan`) y
luego:

```bash
ggshield auth login --method token   # pega el token; queda guardado
# o bien:
export GITGUARDIAN_API_KEY="..."     # solo en tu shell, nunca en el repo
```

Verificación:

```bash
ggshield secret scan pre-commit
bun run security:scan
```

El hook `.husky/pre-commit` intenta el escaneo y, si `ggshield` responde que
falta autenticación, avisa y continúa: la falta de clave o de herramienta nunca
bloquea el commit. Funciona tanto con `ggshield auth login` como con
`GITGUARDIAN_API_KEY`.

`gitleaks` no necesita clave:

```bash
GOBIN="$HOME/.local/bin" go install github.com/zricethezav/gitleaks/v8@latest
gitleaks detect --redact --config .gitleaks.toml --source .
```

### Automatizar incidentes

`ggshield` escanea, pero no cierra incidentes. Para eso está
`scripts/gitguardian-incidents.mjs`:

```bash
# Token solo local, con scopes incidents:read e incidents:write
export GITGUARDIAN_INCIDENTS_TOKEN="..."

# Listar (dry-run por defecto; no modifica nada)
bun run security:incidents -- --repo senseikatana/suite-vivirdeia
bun run security:incidents -- --repo senseikatana/obsidian-vault-gh --limit 50

# Ignorar el placeholder histórico
bun run security:incidents -- \
  --repo senseikatana/suite-vivirdeia \
  --file workers/.dev.vars.example \
  --ignore false_positive --apply

# Resolver un secreto ya rotado/revocado
bun run security:incidents -- --incident 12345 --resolve --apply

# Resolver sin marcar el secreto como revocado
bun run security:incidents -- --incident 12345 --resolve \
  --secret-revoked false --apply
```

Sin `--apply` **no se modifica nada**. El script no imprime valores de secretos:
solo ID, detector, severidad, repositorio, fichero y estado. Requiere un PAT con
`incidents:read` e `incidents:write`; el token de `ggshield auth login` solo
tiene `scan` y no sirve para esta tarea. No guardes ese PAT en el repo ni en el
secret de GitHub: es una credencial local de administración.

### `.gitguardian.yaml` y `.gitleaks.toml`

Ambos ficheros **no contienen secretos**: solo excluyen falsos positivos
justificados. `.gitguardian.yaml` ignora por ruta el placeholder de
`wiki/03-variables-de-entorno.md`, el vector de `workers/test/crypto.test.ts` y
la plantilla histórica `workers/.dev.vars.example` (valor tipo “cambia…bytes”,
nunca fue una credencial real). `.gitleaks.toml` usa la misma allowlist. Las
exclusiones deben ser **específicas** (una ruta y un motivo); no
añadas patrones amplios ni desactives detectores para "hacer pasar" un escaneo.
Si un hallazgo es real, rota el secreto y elimínalo del historial; no lo
silencies.

## Comprobaciones locales y auditoría de dependencias

```bash
bun run security:scan       # secretos, .env, ficheros sensibles y auditoría
bun audit --production      # puerta: vulnerabilidades de runtime
bun audit                   # informativo: incluye devDependencies
```

`security:scan` (`scripts/security-scan.sh`) comprueba, en este orden:

1. `.env` ignorado, no trackeado y con permisos `600`.
2. Ausencia de ficheros sensibles versionados.
3. `.env.example` sin valores reales.
4. Patrones de secretos en ficheros trackeados (solo reporta `fichero:línea`).
5. `ggshield` (si hay clave) y `gitleaks` (si está instalado).
6. `bun audit --production` como fallo y `bun audit` como aviso; hoy ambos
   están limpios.

El script **nunca imprime valores**: solo nombres de fichero y líneas. Sale con
código distinto de cero si encuentra un problema real.

### Dependencias

- `bun audit --production` es la **puerta** en CI y en el escaneo local: si hay
  una CVE de runtime, falla.
- `bun audit` (dev) es **informativo**: las CVEs del toolchain no llegan al
  Worker desplegado.
- Estado actual: **0 vulnerabilidades** en runtime y en dev. La única CVE de dev
  (`esbuild 0.18.20`, `GHSA-67mh-4wv8-2f99`, vía
  `drizzle-kit → @esbuild-kit/esm-loader → @esbuild-kit/core-utils`) se corrigió
  con un `overrides` de `esbuild` a `^0.25.12` en `package.json`. Verificado con
  `drizzle-kit --version` y `bun run db:generate --help`.
- Dependabot (`.github/dependabot.yml`) propone actualizaciones semanales de
  npm/Bun y de GitHub Actions, agrupando parches y menores.

## Rotación de secretos

> **No hay que rotar por una fuga en git:** no hubo. Rota si el `.env`, los
> logs de una sesión, una captura de pantalla, una copia de seguridad o los
> logs de CI se han compartido fuera del entorno de confianza.

### Procedimiento general

1. Identifica el secreto expuesto y su alcance.
2. Genera el nuevo valor (`openssl rand -base64 32` o el panel del proveedor).
3. Actualízalo con `wrangler secret put` (no requiere redeploy; el Worker lo lee
   en la siguiente petición).
4. Verifica `GET /api/health` y el flujo afectado.
5. Revoca el valor anterior en el proveedor.
6. Anota fecha, motivo y responsable.

### Por secreto

| Secreto                             | Cómo rotarlo                                                                                    | Efecto                                                                                  |
| :---------------------------------- | :---------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------- |
| `TELEGRAM_BOT_TOKEN`                | `/revoke` en BotFather y copia el token nuevo.                                                  | El token anterior deja de valer; hay que registrar el webhook con el token nuevo.       |
| `TELEGRAM_WEBHOOK_SECRET`           | Genera uno nuevo, `wrangler secret put` y vuelve a llamar a `setWebhook` con `secret_token`.    | Telegram empieza a enviar la cabecera nueva; los mensajes con la antigua reciben `403`. |
| `RADIUM_API_KEY`                    | Rótala en el panel de Radium y actualiza el secreto.                                            | Las llamadas de IA fallan hasta actualizar el secreto.                                  |
| Contraseña de Neon (`DATABASE_URL`) | Rótala en Neon y actualiza la cadena **pooled** con `sslmode=require`.                          | Las conexiones con la contraseña anterior se rechazan.                                  |
| `BETTER_AUTH_SECRET`                | Genera 32 bytes en base64 y actualiza el secreto.                                               | **Invalida todas las sesiones**: los usuarios deben volver a iniciar sesión.            |
| `SECRETS_KEY`                       | Requiere **re-cifrar** los secretos de webhooks antes de retirar la clave anterior (ver abajo). | Si se cambia sin migrar, los webhooks existentes dejan de descifrarse y se omiten.      |

### `SECRETS_KEY`: orden seguro

`SECRETS_KEY` cifra en reposo el secreto de cada webhook con AES-256-GCM
(`workers/src/lib/crypto.ts`) y se serializa como `v1.<iv>.<tag>.<ciphertext>`.
**No hay soporte de múltiples claves ni un comando de re-cifrado**: el prefijo
`v1` versiona el formato, no la clave. Por eso la rotación exige cuidado:

1. **No borres ni sobrescribas la clave anterior** hasta terminar la migración.
2. Con la clave anterior todavía configurada, descifra cada fila
   `webhook.secret_enc` y vuelve a cifrarla con la clave nueva. Hazlo en una
   operación controlada (script de mantenimiento o consola de administración),
   nunca en caliente desde una petición de usuario.
3. Si el re-cifrado y el cambio de binding no son atómicos, planifica una
   ventana breve: entre ambos pasos las entregas pueden fallar.
4. Actualiza `SECRETS_KEY` con `wrangler secret put`.
5. Verifica que todos los webhooks activos descifran y entregan
   (`lastStatus: ok:200`). Los fallos de descifrado se registran como
   `[webhooks] no se pudo descifrar <id>` y ese webhook se omite en silencio.
6. Solo entonces destruye la clave anterior en un lugar seguro.

> **Recomendación:** añadir identificador de clave (`kid`) y descifrado con
> clave anterior durante una ventana de transición, más un comando
> `security:rotate-key` idempotente. Hoy no existe; está en el roadmap.

## Autorización de `/team` y webhook de Telegram

### Bandeja interna (`/api/team`, `/team`)

Antes, cualquier cuenta registrada podía listar, leer y responder el soporte y
enviar mensajes por Telegram: `resolveSupportOwner()` se usaba como si fuera el
usuario de la sesión. Ahora la sesión **no basta**:

- El usuario debe figurar en `SUPPORT_AGENT_EMAILS` (lista separada por comas,
  sin distinguir mayúsculas ni espacios) **o** ser el dueño de los datos
  (`SUPPORT_OWNER_EMAIL` o, si falta, la cuenta más antigua).
- Cualquier otra cuenta recibe `403` en `/api/team/*` y es redirigida fuera de
  `/team`.
- `resolveSupportOwner()` sigue siendo la fuente de `owner_id` para la
  **propiedad de los datos** (qué conversaciones se listan y a quién se
  asignan), no la identidad del usuario ni la autorización por sí sola.
- La conversación concreta debe pertenecer a ese `owner_id`; si no, `404`.

Si `SUPPORT_AGENT_EMAILS` se omite o queda vacío, solo el dueño conserva
acceso: es un modo seguro por defecto para instalaciones de un solo equipo.

```bash
# Producción
bunx wrangler secret put SUPPORT_AGENT_EMAILS --name suite-vivirdeia
# Local (.env), p. ej.:
SUPPORT_AGENT_EMAILS=ana@dominio.com,soporte@dominio.com
```

### Webhook de Telegram (fail-closed)

- `verifyTelegramSecret()` devuelve `false` si falta
  `TELEGRAM_WEBHOOK_SECRET` o la cabecera `X-Telegram-Bot-Api-Secret-Token`.
  **No hay modo «sin verificación»**: sin secreto, `/api/telegram` responde
  `403`.
- El cuerpo se limita a ~1 MB y a 100 updates por petición (`413` si se
  supera) antes de parsear, para acotar memoria y CPU ante payloads abusivos.
- El primer webhook sin secreto deja un aviso claro en logs (una vez por
  isolate), sin repetirlo en cada petición.

## Hallazgos pendientes y roadmap

Prioridad: **P1** antes de abrir el producto a terceros, **P2** siguiente
trimestre, **P3** cuando el resto esté estable. Todo lo de esta sección es
**recomendación**, salvo que se indique lo contrario.

| Prioridad | Hallazgo                                          | Estado actual (**confirmado**)                                                                                                          | Acción propuesta                                                                                                                                  |
| :-------- | :------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| P1        | RLS multi-tenant                                  | El aislamiento se aplica en la capa de aplicación (`owner_id` desde la sesión). El esquema documenta RLS pero no hay políticas activas. | Activar `ENABLE`/`FORCE ROW LEVEL SECURITY` y políticas `USING (owner_id = current_setting('app.user_id')::uuid)`; probar con un rol restringido. |
| P1        | Ciclo de vida de `SECRETS_KEY`                    | Una sola clave, sin `kid` ni re-cifrado automatizado.                                                                                   | Soporte de clave anterior + `security:rotate-key` idempotente + runbook probado.                                                                  |
| P1        | Tokens de API                                     | **No existen** tokens propios de larga duración; las conversaciones usan UUID.                                                          | Si se abre una API: tokens con hash en reposo, scopes, caducidad, revocación y `lastUsedAt`.                                                      |
| P2        | Alertas y retención de auditoría                  | `activity_log` guarda actividad por `owner_id`; no hay alertas ni política de retención.                                                | Definir retención, exportar a logs y alertar sobre patrones anómalos.                                                                             |
| P2        | SBOM y procedencia                                | Se publican artefactos con `SHA256SUMS`, pero no un SBOM.                                                                               | Generar CycloneDX en cada release y adjuntarlo a los artefactos.                                                                                  |
| P2        | Respuesta a incidentes                            | Sin runbook específico de fuga de secretos más allá de esta guía.                                                                       | Añadir runbook con plazos, responsables y plantilla de comunicación.                                                                              |
| P3        | CVE dev-only de `esbuild` (`GHSA-67mh-4wv8-2f99`) | 1 moderada, solo servidor de desarrollo; no afecta al Worker.                                                                           | Esperar la actualización de `drizzle-kit`/toolchain; no exponer el servidor de desarrollo a redes no confiables.                                  |

## Cómo reportar una vulnerabilidad

**No abras un issue público con detalles explotables.** Usa un canal privado:

1. **GitHub Security Advisories** (recomendado): pestaña **Security → Report a
   vulnerability** del repositorio, si está habilitada.
2. Si no está disponible, contacta al mantenedor por el canal privado habitual
   e incluye una prueba de concepto mínima.

Incluye, cuando puedas: versión o commit afectado, pasos de reproducción,
impacto estimado y cualquier mitigación temporal. Se acusará recibo y se
coordinará la divulgación; no publiques el detalle hasta que exista una
corrección o una fecha acordada.

## Referencias

- Wiki de seguridad: [`wiki/11-seguridad.md`](./wiki/11-seguridad.md)
- Variables de entorno: [`wiki/03-variables-de-entorno.md`](./wiki/03-variables-de-entorno.md)
- Despliegue y secretos: [`wiki/04-despliegue-cloudflare.md`](./wiki/04-despliegue-cloudflare.md)
- Cloudflare Workers: <https://developers.cloudflare.com/workers/>
- GitGuardian `ggshield`: <https://docs.gitguardian.com/ggshield-docs/>
- GitHub Secret Scanning: <https://docs.github.com/code-security/secret-scanning>
