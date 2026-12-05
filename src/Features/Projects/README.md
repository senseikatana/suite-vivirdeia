# Projects

CRUD de ejecuciones guardadas. Es una slice simple: no necesita
`Domain`/`UseCases`/`Adapters` separados mientras siga siendo CRUD.

## Capas

- `ProjectsService.ts`: consultas Drizzle + operaciones de negocio.
- `UI/ProjectsBrowser.vue`.

## Facade

`projects` (`ProjectsFacade.instance`):

```ts
await projects.save(env, ownerId, input);
await projects.create(env, ownerId, input);
await projects.count(env, ownerId);
await projects.list(env, ownerId, options);
await projects.get(env, ownerId, id);
await projects.rename(env, ownerId, id, title);
await projects.remove(env, ownerId, id);
```

Si aparecen reglas, canales o integraciones, se divide en
`Domain`/`UseCases`/`Adapters` sin cambiar la facade.
