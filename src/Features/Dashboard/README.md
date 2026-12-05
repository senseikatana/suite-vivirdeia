# Dashboard

Métricas del inicio y actividad reciente.

## Capas

- `DashboardService.ts`: agregaciones y consultas.
- Sin `Domain`/`UseCases`/`Adapters`/`UI` propios: la página consume la facade.

## Facade

`dashboard` (`DashboardFacade.instance`):

```ts
await dashboard.stats(env, userId);
await dashboard.recentActivity(env, userId, limit);
```
