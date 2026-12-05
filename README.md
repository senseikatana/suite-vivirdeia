# Mi Suite

Clon funcional (legítimo, para uso personal y demostración técnica) de una suite
SaaS de herramientas de IA para agencias. Stack propio, arquitectura limpia, sin
marcas ni prompts propietarios de terceros.

- **Frontend:** Astro 7 (estático, Cloudflare Pages) + View Transitions (`ClientRouter`) + islas Vue 3 + shadcn-vue / Tailwind v4.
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

## Comandos

| Comando                        | Acción                           |
| :----------------------------- | :------------------------------- |
| `bun dev`                      | Frontend Astro en localhost:4321 |
| `bun build`                    | Build estático a `./dist`        |
| `cd workers && bun run dev`    | Worker Hono en localhost:8787    |
| `cd workers && bun run deploy` | Desplegar el Worker a Cloudflare |
