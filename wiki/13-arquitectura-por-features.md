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
├── Domain/        # Tipos, reglas y puertos. TypeScript puro.
├── UseCases/      # Casos de uso. Orquestan Domain + puertos.
├── Adapters/      # Drizzle, IA, Telegram, filesystem.
├── UI/            # Islas Vue propias de la feature.
└── index.ts       # Composition root.
```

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

## Features

| Feature     | Estado      | Notas                                                                                 |
| :---------- | :---------- | :------------------------------------------------------------------------------------ |
| `Support`   | Completa    | Domain + UseCases + Adapters (Drizzle, IA, Telegram) + UI. Tests con repo en memoria. |
| `Assistant` | Completa    | Puertos para IA, Knowledge, contexto del proyecto y lector de webs.                   |
| `Knowledge` | Completa    | Repositorio Drizzle + full-text; casos de uso finos.                                  |
| `Tools`     | Completa    | Registry Open/Closed + definiciones; ya era vertical.                                 |
| `Projects`  | Servicio    | CRUD simple; se dividirá si crece.                                                    |
| `Dashboard` | Servicio    | Métricas de inicio.                                                                   |
| `CRM`       | Servicio    | Clientes, contactos, campañas.                                                        |
| `Activity`  | Servicio    | Log de ejecuciones.                                                                   |
| `Webhooks`  | Adaptadores | HMAC + almacén de webhooks.                                                           |

## Ejemplo: Support

```text
SupportChat.vue
  → POST /api/public/conversations/:id/messages
  → Features/Support/index.ts (composition root)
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
2. Define `Domain` (tipos, reglas, puertos).
3. Escribe `UseCases` que reciban los puertos.
4. Implementa `Adapters` (Drizzle, IA, canal, filesystem).
5. Crea `index.ts` como composition root.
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
