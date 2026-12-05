# Support

Ayuda pública (web y Telegram), bandeja del equipo y derivación a personas.

## Capas

- `Domain/`: `Conversation`, `HandoffRules`, `SupportAgentPolicy`, `Ports`,
  `TelegramAgentState`, `Errors`.
- `UseCases/`: abrir/leer conversación, publicar mensaje, derivar, responder
  como persona, ingerir un update de Telegram y autorizar agentes.
- `Adapters/`:
  - `Persistence/DrizzleConversationRepository.ts`
  - `Assistant/AiSupportAssistant.ts`
  - `Telegram/` (`Updates`, `Channel`, `ChannelSender`, `Contract`, `Agent`,
    `Dispatch`, `DispatchCloudflare`).
- `UI/`: `SupportChat.vue`, `TeamInbox.vue`.

## Facade

`support` (`SupportFacade.instance`):

```ts
await support.open(env, input);
await support.handleVisitorMessage(env, input);
await support.handleTelegramMessage(env, input);
await support.requestHandoff(env, input);
await support.isAgent(env, user);
await support.listTeam(env, ownerId, status);
await support.getTeam(env, { ownerId, id });
await support.applyTeamAction(env, input);
```

## Excepción de Telegram

El webhook importa `dispatchTelegramUpdate` directamente de
`Adapters/Telegram/Dispatch` para que el alias de Vite lo sustituya por
`DispatchCloudflare` en el build de Workers. El resto de operaciones pasan por
la facade.
