# Activity

Registro de ejecuciones de herramientas y listado paginado.

## Capas

- `ActivityService.ts`: `logToolRun` y `listActivity`.
- Sin `Domain`/`UseCases`/`Adapters`/`UI` propios.

## Facade

`activity` (`ActivityFacade.instance`):

```ts
await activity.log(env, userId, tool, result);
await activity.list(env, userId, { limit, offset });
```

`logToolRun` nunca lanza: un fallo de logging no debe romper la respuesta al
usuario.
