# Tools

Registry Open/Closed de herramientas + definiciones autocontenidas.

## Capas

- `Domain/`: `Registry`, `Result`, `Answers`.
- `Adapters/`: `AiOutput` (parseo/normalización de salida de IA).
- `Definitions/`: una herramienta por archivo; `index.ts` las registra.
- `UI/`: `Wizard.vue`.

No tiene `UseCases/` ni `Presentation/`: el registry ya es la API de la feature.

## Facade

`tools` (`ToolsFacade.instance`):

```ts
tools.get(slug);
tools.list();
tools.definitions();
tools.count();
```

Añadir una herramienta: crear `Definitions/<slug>.ts` y registrarla en
`Definitions/index.ts`. Ni rutas ni frontend cambian.
