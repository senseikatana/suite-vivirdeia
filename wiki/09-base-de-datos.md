# 09 · Base de datos

Neon Postgres serverless con Drizzle ORM y el driver HTTP
(`@neondatabase/serverless`). El esquema vive en `workers/src/db/schema.ts`.

## Convenciones

- IDs `text` generados con `crypto.randomUUID()` (portable Node/Workers).
- Fechas `timestamp` con `defaultNow()` y `$onUpdate`.
- Toda tabla de dominio tiene `owner_id` con FK a `user.id` y
  `ON DELETE CASCADE`.
- `owner_id` **siempre** sale de la sesión, nunca del body.
- RLS nativo de Postgres es un hardening opcional; la API ya filtra por dueño.

## Tablas

### Auth (Better Auth)

| Tabla          | Campos clave                                                            |
| :------------- | :---------------------------------------------------------------------- |
| `user`         | `id`, `name`, `email` (único), `emailVerified`, `image`, timestamps.    |
| `session`      | `id`, `token` (único), `expiresAt`, `ipAddress`, `userAgent`, `userId`. |
| `account`      | `providerId`, `accountId`, `userId`, tokens OAuth, `password`.          |
| `verification` | `identifier`, `value`, `expiresAt`.                                     |

### CRM y actividad

| Tabla          | Campos clave                                                       |
| :------------- | :----------------------------------------------------------------- |
| `client`       | `name`, `company`, `email`, `phone`, `status`, `notes`.            |
| `contact`      | `clientId` (opcional), `name`, `email`, `phone`, `role`, `status`. |
| `campaign`     | `name`, `channel`, `status`, `budget`, `notes`.                    |
| `activity_log` | `toolSlug`, `toolTitle`, `summary`, `createdAt`.                   |
| `webhook`      | `url`, `secretEnc`, `active`, `lastStatus`.                        |

### Producto

| Tabla                  | Campos clave                                                                                                        |
| :--------------------- | :------------------------------------------------------------------------------------------------------------------ |
| `project`              | `toolSlug`, `toolTitle`, `title`, `kind`, `prompt`, `resultJson`, `resultMd`, `score`, `answers`.                   |
| `knowledge_doc`        | `title`, `content`, `sourceUrl`, `tags`, `enabled`, `visibility`.                                                   |
| `conversation`         | `channel`, `externalId`, `visitorName`, `visitorEmail`, `visitorPhone`, `status`, `handoffReason`, `lastMessageAt`. |
| `conversation_message` | `conversationId`, `role`, `content`, `createdAt`.                                                                   |

`kind` de `project`: `prompt`, `json`, `text` o `score`.
`visibility` de `knowledge_doc`: `private` (interno) o `public` (ayuda).
`status` de `conversation`: `bot`, `waiting`, `human`, `closed`.
`role` de `conversation_message`: `user`, `assistant`, `human`, `system`.

## Índices

- `conversation`: `ownerId`, `status`, `lastMessageAt`, `(channel, externalId)`.
- `conversation_message`: `conversationId`, `createdAt`.
- `knowledge_doc`: `ownerId`, `updatedAt`.
- `project`: `ownerId`, `toolSlug`, `createdAt`.
- `activity_log`: `ownerId`, `createdAt`.
- `client/contact/campaign/webhook`: `ownerId` (+ `clientId` en contact).

## Migraciones

Los comandos se ejecutan desde la **raíz**; `workers/` solo contiene el esquema
y las migraciones.

```bash
bun run db:generate   # genera SQL a partir del esquema
bun run db:migrate    # aplica pendientes
```

- `workers/drizzle/` está en `.gitignore`; las migraciones no se versionan por
  defecto. Si quieres conservarlas en git, elimina `workers/drizzle/` del ignore.
- Aplica siempre las migraciones antes de desplegar código que use columnas
  nuevas (por ejemplo `knowledge_doc.visibility` y las tablas de conversación).
- `db:push` sincroniza sin migración: úsalo solo en prototipos.

## Búsqueda full-text

`retrieveKnowledge` usa:

```sql
to_tsvector('spanish', title || ' ' || content)
```

con `to_tsquery('spanish', 'pref1:* | pref2:* | ...')` y `ts_rank`.
Los términos se recortan a 5 caracteres para cubrir variantes. Si no hay
coincidencias, se devuelven los documentos recientes habilitados.

No hay índice GIN en el esquema actual; con pocos documentos es suficiente.
Para volumen alto, añade:

```sql
CREATE INDEX knowledge_doc_fts_idx ON knowledge_doc
USING GIN (to_tsvector('spanish', coalesce(title,'') || ' ' || coalesce(content,'')));
```

## Consultas útiles

```sql
-- Conversaciones por estado
select status, count(*) from conversation group by status order by 2 desc;

-- Últimas conversaciones
select id, channel, status, visitor_email, last_message_at
from conversation order by last_message_at desc limit 20;

-- Documentos públicos
select title, length(content), updated_at
from knowledge_doc where visibility = 'public' and enabled order by updated_at desc;

-- Usuarios
select id, email, created_at from "user" order by created_at;
```

## Copias de seguridad

Neon ofrece _point-in-time restore_ y branching. Para un backup lógico:

```bash
pg_dump "$DATABASE_URL" --no-owner --no-privileges -f backup.sql
psql "$DATABASE_URL" -f backup.sql
```

Evita `pg_dump` contra la cadena pooled si tu plan lo limita; usa la directa.

## Limpieza de datos de prueba

```sql
delete from conversation
where external_id like 'dev-%' or external_id like 'smoke-%' or external_id like 'prod-%';
```

Los mensajes se eliminan en cascada.
