# `workers/` — motor backend compartido

Esta carpeta ya **no** es un Worker independiente ni tiene su propio
`package.json`, `node_modules` o lockfile. Es el módulo de servidor que importa
la app Astro mediante el alias `@workers/*`:

- `src/db/` — esquema Drizzle y cliente Neon.
- `src/auth/` — Better Auth.
- `src/lib/ai/` — cliente modular de IA y proveedores.
- `src/lib/tools/` — registry y definiciones de herramientas.
- `src/lib/{assistant,context,knowledge,prompt}/` — prompts y RAG.
- `src/lib/crypto.ts` — HMAC y AES-256-GCM.
- `test/` — tests de `bun test`.
- `drizzle/` — migraciones (ignoradas por git).
- `drizzle.config.ts` y `better-auth.config.ts` — configuración de las CLI.

Las dependencias se resuelven desde el `node_modules` de la raíz. Todos los
comandos se ejecutan **desde la raíz**:

```bash
bun run db:generate
bun run db:migrate
bun run db:push
bun run auth:generate
bun run typecheck:worker
bun test
```

El Worker de producción es la propia app Astro (`dist-worker/`), configurada en
`astro.config.cloudflare.mjs` y `wrangler.ssr.jsonc`.
