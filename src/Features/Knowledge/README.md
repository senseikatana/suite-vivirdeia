# Knowledge

Base de conocimiento del usuario y recuperación full-text para RAG.

## Capas

- `Domain/`: tipos (`Knowledge`, `RetrievedKnowledge`), puerto
  `KnowledgeRepository` y utilidades de texto (`Text`).
- `UseCases/`: listar, leer, crear, actualizar, borrar y recuperar.
- `Adapters/Persistence/`: `DrizzleKnowledgeRepository`.
- `UI/`: `KnowledgePanel.vue`.

## Facade

`knowledge` (`KnowledgeFacade.instance`):

```ts
await knowledge.list(env, ownerId);
await knowledge.get(env, ownerId, id);
await knowledge.create(env, ownerId, input);
await knowledge.update(env, ownerId, id, patch);
await knowledge.remove(env, ownerId, id);
await knowledge.retrieve(env, ownerId, query, limit, visibility);
knowledge.toPrompt(documents);
```
