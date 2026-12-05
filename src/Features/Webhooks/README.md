# Webhooks

Suscripciones salientes firmadas con HMAC-SHA256.

## Capas

- `Adapters/Hmac.ts`: firma y verificación en tiempo constante.
- `Adapters/WebhookStore.ts`: CRUD, secretos cifrados y estado de entrega.
- `UI/WebhooksPanel.vue`.

No necesita `Domain`/`UseCases` propios: la facade agrupa los adaptadores.

## Facade

`webhooks` (`WebhooksFacade.instance`):

```ts
await webhooks.activeWithSecrets(env, ownerId);
await webhooks.sign(body, secret);
await webhooks.verify(body, signature, secret);
await webhooks.list(env, ownerId);
await webhooks.create(env, ownerId, url);
await webhooks.setActive(env, ownerId, id, active);
await webhooks.remove(env, ownerId, id);
await webhooks.markStatus(env, ownerId, id, status);
```

La cabecera de firma es `SIGNATURE_HEADER` (`x-suite-signature`).
