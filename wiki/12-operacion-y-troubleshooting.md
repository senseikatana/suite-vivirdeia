# 12 · Operación y troubleshooting

## Runbook: desplegar

```bash
git status                       # árbol limpio
bun run check                    # 0 errores
bun test                         # 87 tests
bun run lint                     # 0 errores
bun run deploy
```

Comprueba la salida: `Uploaded suite-vivirdeia` + `Current Version ID`.

## Runbook: verificar producción

```bash
curl -s https://suite.senseikatana.com/api/health

for p in support en/support ca/support fr/support; do
  printf "%-11s " "$p"
  curl -s -o /dev/null -w "%{http_code} " "https://suite.senseikatana.com/$p"
  curl -s "https://suite.senseikatana.com/$p" | grep -o 'html lang="[^"]*"'
done

curl -s -o /dev/null -w "team %{http_code}\n" \
  https://suite.senseikatana.com/team
curl -s -o /dev/null -w "team-api %{http_code}\n" \
  https://suite.senseikatana.com/api/team/conversations
```

Esperado: health OK; 200 en los cuatro idiomas con su `lang`; `team` 302;
`team-api` 401.

## Runbook: probar el flujo público

```bash
EXID="ops-$(date +%s)-abc12345"
ID=$(curl -s -X POST https://suite.senseikatana.com/api/public/conversations \
  -H 'content-type: application/json' \
  -d "{\"externalId\":\"$EXID\"}" \
  | python3 -c 'import json,sys;print(json.load(sys.stdin)["conversation"]["id"])')

curl -s -X POST "https://suite.senseikatana.com/api/public/conversations/$ID/messages" \
  -H 'content-type: application/json' \
  -d '{"content":"Hola, quiero hablar con una persona","locale":"es"}'
```

Esperado: `status:"waiting"`, `handoff:true`, roles
`["user","assistant","system"]`.

Limpieza:

```bash
bun --env-file=.env - <<'EOF'
import { neon } from "@neondatabase/serverless";
const sql = neon(process.env.DATABASE_URL);
const rows = await sql`delete from conversation where external_id like 'ops-%' returning id`;
console.log("borradas", rows.length);
EOF
```

## Runbook: migraciones

```bash
bun run db:generate
bun run db:migrate
```

Aplica antes de desplegar código que use columnas nuevas. Verifica con:

```sql
select column_name from information_schema.columns
where table_name = 'knowledge_doc';
```

## Logs

```bash
bunx wrangler tail suite-vivirdeia
bunx wrangler deployments list --name suite-vivirdeia
```

En local:

```bash
bunx astro dev logs
```

## Errores comunes

### La app redirige a `/login` en bucle

- Cookies corruptas o `BETTER_AUTH_SECRET` distinto entre despliegues.
- `BETTER_AUTH_URL`/`APP_ORIGIN` no coinciden con el dominio.
- Solución: cierra sesión, borra cookies, revisa secretos y vuelve a entrar.

### `/en/...` renderiza en español

- El middleware no está resolviendo `originPathname`.
- Revisa `src/middleware.ts` y que la reescritura conserve el locale.
- Comprueba `content-language` en la respuesta.

### `/api/health` dice `"ai":"ollama"` en producción

- Falta `AI_PROVIDER` como secreto.
- Configúralo y verifica de nuevo. No requiere redeploy.

### Las llamadas a IA fallan

- Clave inválida, modelo inexistente o proveedor sin saldo.
- Revisa `RADIUM_*` / `OPENAI_*` y `wrangler tail`.
- En local, si usas Ollama, comprueba `ollama serve` y el modelo descargado.

### `/support` devuelve 503

- No hay cuenta receptora: la base no tiene usuarios o
  `SUPPORT_OWNER_EMAIL` no coincide con ninguno.
- Regístrate o corrige el secreto.

### El asistente público no responde

- No hay documentos `public` y el prompt deriva (comportamiento esperado).
- Error del proveedor de IA → la conversación pasa a `waiting` con motivo
  `assistant_error`; revisa logs.
- Límite de 30 mensajes/hora → `429`.

### Telegram: webhook 403

- `TELEGRAM_WEBHOOK_SECRET` distinto del `secret_token` del webhook.
- Vuelve a registrar el webhook con `setWebhook` usando el valor actual.

### Telegram: no llegan mensajes

- `allowed_updates` no incluye `message`.
- El webhook no está registrado: revisa `getWebhookInfo`.
- URL no accesible por HTTPS o Worker caído.
- Revisa `wrangler tail` durante un mensaje de prueba.

### Telegram: los mensajes no se envían

- Modo solo-historial: falta `TELEGRAM_BOT_TOKEN`.
- Token revocado (`401`): genera uno nuevo con BotFather (`/revoke`).
- `chat_id` inválido o el usuario bloqueó el bot.

### El deploy dice “No targets deployed”

- Es normal con custom domain. Lo relevante es `Uploaded` y `Version ID`.

### Error de tipos en el build

```bash
bunx astro check
bunx tsc -p workers --noEmit
```

Corrige antes de desplegar.

### `v-html` en el lint

- Dos avisos esperados en `SupportChat.vue` y `TeamInbox.vue`.
- El Markdown se renderiza con `html: false`; no los silencies salvo que
  cambie el renderer.

## Mantenimiento

- Revisa `wrangler deployments list` tras cada release.
- Borra conversaciones cerradas antiguas según tu política de retención.
- Rota claves si sospechas filtración.
- Mantén el contenido público actualizado: el RAG no inventa datos.
- Revisa la calidad de los documentos: títulos claros, un tema por documento.

## Contactos y referencias

- Cloudflare Workers: <https://developers.cloudflare.com/workers/>
- Neon: <https://neon.tech/docs>
- Drizzle: <https://orm.drizzle.team/docs/overview>
- Better Auth: <https://www.better-auth.com/docs>
- Telegram Bot API: <https://core.telegram.org/bots/api>
