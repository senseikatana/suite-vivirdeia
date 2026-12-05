# 13 · Arquitectura por features

## Decisión

Mi Suite usa un **monolito modular por features** (Vertical Slice) con la regla
de dependencias de Clean Architecture dentro de cada feature. La referencia
completa, con el árbol y los flujos, está en
[`ARCHITECTURE.md`](../ARCHITECTURE.md).

No se aplicó Clean Architecture “de manual” (entidades, casos de uso y
repositorios globales) porque:

- La complejidad real del producto está en la **orquestación de I/O** (IA,
  Neon, Telegram, webhooks), no en un dominio con decenas de invariantes.
- Astro impone routing por ficheros y Hono/Vue ya son mecanismos de entrega.
- El proyecto lo mantiene una sola persona: la ceremonia debe pagarse sola.
- En Workers, más indirección también significa más bundle y cold start.

La captura del curso (“las capas viven dentro de cada feature”) es exactamente
el destino: **features verticales + fronteras limpias dentro**.

## Estructura

```text
src/Features/<Feature>/
├── Domain/        # (opcional) Tipos, reglas y puertos.
├── UseCases/      # (opcional) Casos de uso.
├── Adapters/      # (opcional) Drizzle, IA, Telegram, filesystem.
├── UI/            # (opcional) Islas Vue propias.
└── index.ts       # Facade singleton + composition root.
```

No todas las features tienen las cuatro capas. Solo se crean las que aportan
valor: `Support`, `Assistant`, `Knowledge` y `Tools` usan varias; `Projects`,
`Dashboard`, `CRM`, `Activity` y `Webhooks` usan las mínimas.

Carpetas transversales:

- `src/Platform/`: `Env`, `Database`, `Auth`.
- `src/Shared/`: utilidades puras compartidas (`Translate`, `Markdown`,
  `Theme`, `DataTable`, `Catalog`, `Utils`, `AuthClient`).
- `workers/`: motor/plataforma del Worker (esquema Drizzle, Better Auth,
  proveedores de IA, prompts, crypto). Sigue teniendo su propio `tsconfig` y se
  importa con `@workers/*` solo desde adaptadores.

### PascalCase y excepciones

Las carpetas de arquitectura usan PascalCase descriptivo (`Features`, `Support`,
`Domain`, `UseCases`, `Adapters`, `UI`, `Platform`, `Shared`). Se mantienen en
minúsculas `src/pages`, `src/layouts`, `src/i18n`, `src/styles` (Astro) y
`workers/` (motor con configuración propia).

## Regla de dependencias

| Capa       | Puede importar                                   | No puede importar                                                  |
| :--------- | :----------------------------------------------- | :----------------------------------------------------------------- |
| `Domain`   | `Domain` de su feature, tipos de `Shared`/`i18n` | Astro, Hono, Drizzle, Vue, `@/Platform`, `Adapters`, `UI`, `node:` |
| `UseCases` | `Domain`, puertos, API pública de otra feature   | Astro, Hono, Drizzle, Vue, `@/Platform`, `Adapters`, `UI`, `node:` |
| `Adapters` | `Domain`, `@/Platform`, `@workers/*`, SDKs       | `UI`                                                               |
| `UI`       | `UseCases`/tipos, `Shared`, `i18n`               | Drizzle, `@workers/db`, `@/Platform`, `Adapters`                   |
| `index.ts` | Todo (composition root)                          | —                                                                  |

Se comprueba con:

```bash
bun run architecture:check
```

`scripts/check-architecture.mjs` falla si `Domain`, `UseCases` o `UI` importan
algo prohibido. También corre en el job `repo-hardening` de CI.

## Facade singleton

Cada feature expone una clase facade singleton con métodos flecha. Las rutas y
páginas consumen la instancia, no los adaptadores:

```ts
// src/Features/Support/index.ts
export class SupportFacade {
  static readonly instance = new SupportFacade();

  private conversations = (env: ServerEnv) => createConversationRepository(env);

  open = (env: ServerEnv, input: OpenInput) =>
    openConversation({ conversations: this.conversations(env) }, input);
}

export const support = SupportFacade.instance;
```

```ts
// src/pages/api/public/conversations/index.ts
const conversation = await support.open(c.env, { ownerId, externalId });
```

Reglas:

- Métodos **arrow** para conservar `this` al desestructurar o pasar callbacks.
- La facade **no guarda estado de request**; los adaptadores se construyen por
  llamada a partir del `env`.
- `Domain` y `UseCases` no importan la facade ni adaptadores.
- El webhook de Telegram importa `Dispatch` directamente para que el alias de
  Vite lo sustituya por `DispatchCloudflare` en Workers.
- En páginas, evita nombres locales que colisionen con la facade
  (`projectList`, `hookList`…).

## Features

| Feature     | Capas                                | Notas                                        |
| :---------- | :----------------------------------- | :------------------------------------------- |
| `Support`   | Domain + UseCases + Adapters + UI    | Tests con repo en memoria.                   |
| `Assistant` | Domain + UseCases + Adapters + UI    | Puertos para IA, Knowledge, contexto y webs. |
| `Knowledge` | Domain + UseCases + Adapters + UI    | Repositorio Drizzle + full-text.             |
| `Tools`     | Domain + Adapters + Definitions + UI | Registry Open/Closed.                        |
| `Projects`  | Servicio + UI                        | CRUD simple; se dividirá si crece.           |
| `Dashboard` | Servicio                             | Métricas de inicio.                          |
| `CRM`       | Servicio                             | Clientes, contactos, campañas.               |
| `Activity`  | Servicio                             | Log de ejecuciones.                          |
| `Webhooks`  | Adapters + UI                        | HMAC + almacén de webhooks.                  |

## Ejemplo: Support

```text
SupportChat.vue
  → POST /api/public/conversations/:id/messages
  → support.handleVisitorMessage (facade singleton)
  → PostVisitorMessage (UseCase)
      ├─ ConversationRepository (puerto) → DrizzleConversationRepository
      └─ SupportAssistant (puerto) → AiSupportAssistant → IA + Knowledge
```

El mismo caso de uso lo usa Telegram:

```text
POST /api/telegram
  → Dispatch (alias Cloudflare) → TelegramAgent (DO por chat_id)
  → IngestTelegramMessage (UseCase) → PostVisitorMessage
```

## Cómo añadir una feature

1. Crea `src/Features/MiFeature/`.
2. Añade solo las capas que necesites (no fuerces las cuatro).
3. Define los puertos si hay infraestructura que pueda cambiar.
4. Crea `index.ts` con una facade singleton de métodos flecha.
5. Añade un `README.md` con las capas y la API de la facade.
6. Añade tests de casos de uso con dobles en memoria.
7. Ejecuta `bun run check`, `bun test`, `bun run architecture:check` y
   `bun run build:worker`.

## Qué no hacer

- No mover `src/pages` a `Features`: Astro necesita su carpeta.
- No crear una entidad por tabla.
- No meter Drizzle, Hono o Astro en `Domain`.
- No hacer un big-bang: se migra feature a feature con tests.
- No usar Clean Architecture en CRUD simple si no aporta; un servicio de feature
  es suficiente hasta que aparezcan reglas o canales nuevos.
