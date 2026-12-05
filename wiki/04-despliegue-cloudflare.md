# 04 · Despliegue en Cloudflare

## Modelo de despliegue

- Un único Worker: `suite-vivirdeia`.
- SSR real con `@astrojs/cloudflare`; los assets estáticos se sirven con el
  binding `ASSETS`.
- Dominio público: `https://suite.senseikatana.com` (custom domain).
- `workers_dev: false`: no hay URL `*.workers.dev`.

## Archivos implicados

| Archivo                                        | Función                                                                               |
| :--------------------------------------------- | :------------------------------------------------------------------------------------ |
| `astro.config.cloudflare.mjs`                  | Adapter Cloudflare, `outDir: ./dist-worker`, alias de entorno, `envDir: ./env-empty`. |
| `wrangler.ssr.jsonc`                           | Nombre, compatibilidad, observabilidad y binding/migración del `TelegramAgent`.       |
| `package.json` → `build:worker` / `deploy:ssr` | Build y subida.                                                                       |
| `public/_headers`                              | Caché inmutable para `/_astro/*`.                                                     |

## Build y deploy

```bash
bun run check
bun test
bun run lint
bun run deploy
```

`bun run deploy` ejecuta:

```text
astro build --config astro.config.cloudflare.mjs
rm -f dist-worker/server/.dev.vars
wrangler deploy --config dist-worker/server/wrangler.json
```

La salida termina con algo similar a:

```text
Uploaded suite-vivirdeia (13.35 sec)
No targets deployed for suite-vivirdeia (1.86 sec)
Current Version ID: <uuid>
```

**“No targets deployed” es normal**: el custom domain ya está enlazado y el
deploy no recrea rutas. Lo importante es `Uploaded ...` y el `Version ID`.

## Release: tag, GitHub Release y assets

El versionado no se automatiza desde el repositorio. La función global
`onGit push -r` (y `onGit release`) del shell calcula el SemVer, sincroniza
`package.json` y `README.md`, escribe la entrada del `CHANGELOG.md`, crea y sube
el tag y crea el GitHub Release. Su hook global ejecuta después:

```bash
bun run release:assets -- "$tag"
gh release upload "$tag" artifacts/* --clobber
```

`release:assets` es un alias de `bash scripts/release-assets.sh vX.Y.Z` y hace:

1. `bun run build:worker` (el propio script elimina `server/.dev.vars`).
2. Comprueba que `dist-worker` no contenga `.env`, `.env.*`, `.dev.vars`,
   `node_modules`, `.git`, patrones de credenciales ni valores del `.env`
   local. Si encuentra algo, aborta sin crear artefactos.
3. Copia el build a un staging temporal, excluye el estado local de
   `.wrangler` y fija orden, mtime y propietario para no depender de metadatos
   locales (el contenido depende del build; Astro puede incluir valores
   aleatorios).
4. Crea los archivos y verifica que ambos contengan `server/entry.mjs` y
   ninguna ruta prohibida.
5. Escribe `SHA256SUMS` y muestra tamaños y checksums.

| Archivo                                | Contenido                                            |
| :------------------------------------- | :--------------------------------------------------- |
| `suite-vivirdeia-vX.Y.Z-worker.tar.gz` | Build SSR completo (`dist-worker/`) para Unix.       |
| `suite-vivirdeia-vX.Y.Z-worker.zip`    | El mismo build en zip (Windows y descargas simples). |
| `SHA256SUMS`                           | SHA-256 de los dos archivos anteriores.              |

`artifacts/` está en `.gitignore` y se limpia en cada ejecución: el hook sube
`artifacts/*`, así que no deben quedar builds de versiones anteriores. Los
**Source code** (tar.gz/zip) que GitHub añade a cada Release son automáticos y
no sustituyen a estos artefactos, que son el build desplegable.

Comprobación local sin publicar nada:

```bash
bash scripts/release-assets.sh v0.3.0
(cd artifacts && sha256sum -c SHA256SUMS)
tar -tzf artifacts/suite-vivirdeia-v0.3.0-worker.tar.gz | head
unzip -Z1 artifacts/suite-vivirdeia-v0.3.0-worker.zip | head
```

## Verificación posterior

```bash
curl -s https://suite.senseikatana.com/api/health
# {"ok":true,...,"ai":"radium","model":"hal-2.0-preview",...}

for p in support en/support ca/support fr/support; do
  printf "%-11s " "$p"
  curl -s -o /dev/null -w "%{http_code} " "https://suite.senseikatana.com/$p"
  curl -s "https://suite.senseikatana.com/$p" | grep -o 'html lang="[^"]*"'
done

curl -s -o /dev/null -w "team %{http_code}\n" https://suite.senseikatana.com/team
curl -s -o /dev/null -w "team-api %{http_code}\n" https://suite.senseikatana.com/api/team/conversations
curl -s -o /dev/null -w "tg %{http_code}\n" \
  -X POST https://suite.senseikatana.com/api/telegram \
  -H 'content-type: application/json' \
  -H 'x-telegram-bot-api-secret-token: x' \
  -d '{}'
```

Esperado: `support` 200 en los cuatro idiomas con su `lang`; `team` 302 a
`/login`; `team-api` 401; `tg` 403 (secreto inválido).

Prueba funcional del chat público:

```bash
EXID="prod-$(date +%s)-abc12345"
ID=$(curl -s -X POST https://suite.senseikatana.com/api/public/conversations \
  -H 'content-type: application/json' \
  -d "{\"externalId\":\"$EXID\"}" | python3 -c 'import json,sys;print(json.load(sys.stdin)["conversation"]["id"])')

curl -s -X POST "https://suite.senseikatana.com/api/public/conversations/$ID/messages" \
  -H 'content-type: application/json' \
  -d '{"content":"Hola, quiero hablar con una persona","locale":"es"}'
```

Limpia los datos de prueba al terminar (ver
[12 · Operación](./12-operacion-y-troubleshooting.md)).

## Dominio y DNS

El dominio se enlaza una sola vez como **custom domain** y no se declara en
`wrangler.ssr.jsonc` (si ya existe un registro DNS, declararlo falla).

1. Cloudflare → `senseikatana.com` → **DNS → Records**: elimina cualquier
   registro `suite` que apunte a otro hosting.
2. **Workers & Pages → suite-vivirdeia → Settings → Domains & Routes** → añade
   `suite.senseikatana.com`.
3. Espera el certificado (unos minutos).

Por API (requiere token con `Workers` y `DNS`):

```bash
curl -X PUT "https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/workers/domains" \
  -H "Authorization: Bearer <TOKEN>" \
  -H "content-type: application/json" \
  -d '{"environment":"production","hostname":"suite.senseikatana.com","service":"suite-vivirdeia","zone_id":"<ZONE_ID>","zone_name":"senseikatana.com"}'
```

Si el token de Wrangler no tiene `dns_records`, el deploy seguirá funcionando;
solo fallará la gestión DNS por API.

## Logs y versiones

```bash
bunx wrangler tail suite-vivirdeia
bunx wrangler deployments list --name suite-vivirdeia
```

En el dashboard: **Workers & Pages → suite-vivirdeia → Logs / Deployments**.

## Rollback

1. Dashboard → Worker → **Deployments** → elige una versión anterior →
   **Rollback**.
2. O vuelve a desplegar un commit anterior:

```bash
git checkout <commit>
bun run deploy
```

Los secretos no se pierden al hacer rollback (son del Worker, no de la versión).

## Cabeceras y caché

- Middleware: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`,
  `Permissions-Policy`, `Strict-Transport-Security` y `content-language`.
- `public/_headers`: caché inmutable para `/_astro/*`.
- `/api/*` no se cachea.

## Problemas típicos

| Síntoma                      | Causa / solución                                                                                |
| :--------------------------- | :---------------------------------------------------------------------------------------------- |
| “No targets deployed”        | Normal con custom domain; comprueba `Uploaded` y `Version ID`.                                  |
| 403 al gestionar DNS por API | Token sin `dns_records`; usa el dashboard.                                                      |
| 522/523/524                  | El Worker no responde o el dominio no está enlazado; revisa Domains & Routes y `wrangler tail`. |
| Deploy sube un bundle enorme | Revisa que no se haya importado código de servidor en una isla.                                 |
| Secretos ausentes en runtime | `wrangler secret list`; recuerda que `--name` debe ser `suite-vivirdeia`.                       |
| `.dev.vars` en el artefacto  | `deploy:ssr` lo borra; no lo elimines del script.                                               |
