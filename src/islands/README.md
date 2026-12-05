# Islands (Vue 3)

Aquí viven los componentes `.vue` con `client:*`. La siguiente fase añade:

- `ToolWizard.vue` — Wizard genérico que renderiza cualquier herramienta a
  partir de su array de `questions` (contrato en `shared/types.ts`).
- `AuthForm.vue` — login/registro contra el Worker (Better Auth).

El catálogo se obtiene de `GET /api/tools` y se ejecuta con
`POST /api/tools/:slug/run`.
