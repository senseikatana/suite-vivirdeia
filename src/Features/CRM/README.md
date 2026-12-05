# CRM

Clientes, contactos y campañas. CRUD simple; no necesita las cuatro capas.

## Capas

- `CrmService.ts`: validación, consultas Drizzle y operaciones.
- Sin `Domain`/`UseCases`/`Adapters`/`UI` propios: las páginas usan la facade.

## Facade

`crm` (`CrmFacade.instance`):

```ts
crm.isTable(value);
await crm.list(env, ownerId, table);
await crm.create(env, ownerId, table, data);
await crm.update(env, ownerId, table, data);
await crm.remove(env, ownerId, table, data);
```

`CrmError` sigue exportándose para mapear errores en la API.
