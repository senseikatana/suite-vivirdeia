# Assistant

Asistente interno “Ask AI”: prompt, contexto del proyecto, lectura de URLs y
base de conocimiento.

## Capas

- `Domain/`: `Prompt`, `SiteContext`, `Types`, `Ports`.
- `UseCases/`: `RunAssistant`.
- `Adapters/`: `AiClient`, `KnowledgeAdapter`, `ProjectContext`, `SiteReader`.
- `UI/`: `AssistantChat.vue`, `AssistantLauncher.vue`.

## Facade

`assistant` (`AssistantFacade.instance`):

```ts
await assistant.run(env, input);
await assistant.getProjectContext();
await assistant.fetchSite(url);
assistant.siteToPrompt(site);
assistant.normalizeUrl(url);
```

Los puertos (`AssistantAi`, `AssistantKnowledge`, `AssistantProjectContext`,
`AssistantSiteReader`) permiten probar `RunAssistant` sin red, disco ni IA.
