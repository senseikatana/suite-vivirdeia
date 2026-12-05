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

| Comando                        | Acción                           |
| :----------------------------- | :------------------------------- |
| `bun dev`                      | Frontend Astro en localhost:4321 |
| `bun build`                    | Build estático a `./dist`        |
| `cd workers && bun run dev`    | Worker Hono en localhost:8787    |
| `cd workers && bun run deploy` | Desplegar el Worker a Cloudflare |
