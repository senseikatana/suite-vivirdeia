# Features

Cada carpeta es una **vertical slice** de negocio. Las capas son opcionales:
solo existen si la feature las necesita.

| Feature     | Capas presentes                           | UI                                           |
| :---------- | :---------------------------------------- | :------------------------------------------- |
| `Support`   | `Domain`, `UseCases`, `Adapters`, `UI`    | `SupportChat.vue`, `TeamInbox.vue`           |
| `Assistant` | `Domain`, `UseCases`, `Adapters`, `UI`    | `AssistantChat.vue`, `AssistantLauncher.vue` |
| `Knowledge` | `Domain`, `UseCases`, `Adapters`, `UI`    | `KnowledgePanel.vue`                         |
| `Tools`     | `Domain`, `Adapters`, `Definitions`, `UI` | `Wizard.vue`                                 |
| `Projects`  | servicio CRUD + `UI`                      | `ProjectsBrowser.vue`                        |
| `Dashboard` | servicio                                  | —                                            |
| `CRM`       | servicio                                  | —                                            |
| `Activity`  | servicio                                  | —                                            |
| `Webhooks`  | `Adapters` + `UI`                         | `WebhooksPanel.vue`                          |

## Patrón: facade singleton

Cada feature expone una **clase facade singleton** con métodos flecha. Las
rutas, páginas y componentes consumen la instancia, no los adaptadores:

```ts
export class SupportFacade {
  static readonly instance = new SupportFacade();

  open = (env: ServerEnv, input: OpenInput) =>
    openConversation({ conversations: this.conversations(env) }, input);
}

export const support = SupportFacade.instance;
```

Uso:

```ts
const conversation = await support.open(c.env, { ownerId, externalId });
```

Reglas:

- Los métodos son arrow functions para conservar `this` al desestructurar o
  pasar como callback.
- La facade no guarda estado de request: los adaptadores se construyen por
  llamada a partir del `env`.
- `Domain` y `UseCases` no importan la facade ni adaptadores.
- `index.ts` es el único composition root de la feature.

## Añadir una feature

1. Crea `src/Features/MiFeature/`.
2. Añade solo las capas que necesites.
3. Expón una facade singleton en `index.ts`.
4. Añade un `README.md` como los de las features existentes.
5. Valida con `bun run architecture:check`.
