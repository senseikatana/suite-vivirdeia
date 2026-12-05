# Mi Suite

Clon funcional (legítimo, para uso personal y demostración técnica) de una suite
SaaS de herramientas de IA para agencias. Stack propio, arquitectura limpia, sin
marcas ni prompts propietarios de terceros.

- **Frontend:** Astro 7 SSR (`@astrojs/node` en local) + View Transitions (`ClientRouter`) + islas Vue 3 + shadcn-vue / Tailwind v4.
- **Backend:** Cloudflare Workers + Hono. Auth (Better Auth), IA y base de datos.
- **Base de datos:** Neon (Postgres serverless) vía Drizzle + driver HTTP.
- **IA:** cliente modular (OpenAI / Groq / Anthropic / Ollama) por `AI_PROVIDER`.

Ver [`ARCHITECTURE.md`](./ARCHITECTURE.md) para el diseño completo y la guía de setup.

## Estructura rápida

```text
.
├── src/          # Frontend Astro (islas, layouts, páginas)
├── workers/      # Backend Hono (auth, IA, DB, registry de herramientas)
└── shared/       # Contrato TypeScript compartido (sin runtime)
```

## Asistente y proyectos

- **`/assistant`**: chat con la IA del proyecto. Acepta una idea breve (propone
  supuestos en vez de interrogar) y lee automáticamente las URLs que pegues para
  dar contexto de rediseño (título, encabezados, navegación, acciones y texto).
- **Contexto del proyecto**: el asistente y Roadmap Scoper leen `AGENTS.md` y
  `README.md` del directorio de trabajo (cacheado 15 s) y lo inyectan en el
  prompt para respetar el stack y las convenciones.
- **`/projects`**: cada ejecución de una herramienta se guarda automáticamente
  (`prompt`, JSON, texto o score). Puedes buscar, filtrar, copiar, renombrar,
  eliminar y reabrir la consulta. Las respuestas del asistente también se pueden
  guardar con el botón **Guardar**.
- **Roadmap Scoper**: con solo la idea genera sugerencias, preguntas clave,
  riesgos y un brief técnico completo; si indicas una URL existente, la usa como
  referencia real para el rediseño.

## Comandos

| Comando                        | Acción                                 |
| :----------------------------- | :------------------------------------- |
| `bun dev`                      | Frontend Astro en localhost:4321       |
| `bun build`                    | Build SSR a `./dist` (adaptador Node)  |
| `bun run build:static`         | Build 100% estático a `./dist-static`  |
| `bun run preview:static`       | Sirve `dist-static/` en localhost:4322 |
| `bun run deploy`               | Build estático + deploy a Cloudflare   |
| `cd workers && bun run dev`    | Worker Hono en localhost:8787          |
| `cd workers && bun run deploy` | Desplegar el Worker a Cloudflare       |

## Modo estático (sin servidor)

El build estático (`astro.config.static.mjs` + `static-src/`) publica la suite
como SPA: no hay API ni base de datos. Sirve para Cloudflare Workers/Pages, Surge,
Netlify o cualquier hosting de archivos.

- **Auth local:** crear cuenta en `/register`. Usuarios y sesión viven en
  `localStorage` (hash SHA-256 con sal). No es seguridad real: cualquiera con
  acceso al navegador puede leer los datos.
- **Datos locales:** proyectos, CRM (`clients`/`contacts`/`campaigns`) y
  actividad se guardan en `localStorage`, aislados por usuario. Desde
  **Ajustes → Datos locales** puedes exportarlos a JSON o borrarlos.
- **API simulada:** `static-src/lib/api-shim.ts` intercepta `fetch("/api/*")` y
  responde con el registry real de herramientas (`workers/src/lib/tools`). Los
  componentes Vue existentes funcionan sin cambios.
- **IA:** el navegador llama directamente al proveedor configurado en Ajustes
  (Ollama/OpenAI/Groq/Anthropic). En una página HTTPS, Ollama en
  `http://localhost:11434` queda bloqueado por contenido mixto: expón Ollama con
  un túnel HTTPS o usa un proveedor en la nube. Para Ollama en local:
  `OLLAMA_ORIGINS="*" ollama serve`.
- **Contexto:** `AGENTS.md`, `README.md` y `ARCHITECTURE.md` se incrustan en el
  bundle con `?raw`; el asistente los lee sin `node:fs`.

### Cloudflare Workers (recomendado)

`wrangler.jsonc` sirve `dist-static/` como assets con fallback SPA
(`not_found_handling: "single-page-application"`).

```bash
bun run deploy          # build + wrangler deploy
```

El Worker se publica en `https://suite.senseikatana.com` (con `workers_dev:
false` no hay URL `*.workers.dev`). El dominio se enlaza **una sola vez** como
custom domain y no se declara en `wrangler.jsonc` (si se declara, cada deploy
falla mientras exista un registro DNS previo).

Para enlazarlo:

1. En Cloudflare → `senseikatana.com` → **DNS → Records**, borra cualquier
   registro de `suite` (A/CNAME) que apunte a otro hosting (p. ej. Surge).
2. En **Workers & Pages → suite-vivirdeia → Settings → Domains & Routes**,
   añade `suite.senseikatana.com` como custom domain.

También se puede hacer por API:

```bash
curl -X PUT "https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/workers/domains" \
  -H "Authorization: Bearer <TOKEN con Workers y DNS>" \
  -H "content-type: application/json" \
  -d '{"environment":"production","hostname":"suite.senseikatana.com","service":"suite-vivirdeia","zone_id":"<ZONE_ID>","zone_name":"senseikatana.com"}'
```

### Surge

```bash
bun run deploy:surge    # build + surge dist-static/ suite.senseikatana.com
```

Surge usa `200.html` como fallback de SPA; el script de build lo genera.

> Los datos de la versión SSR (Neon, localhost:4321) **no** se migran al modo
> estático: son cuentas y almacenes distintos. La cuenta antigua sigue en Neon.
