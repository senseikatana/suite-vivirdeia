import { SIGNATURE_HEADER, sign, verify, verifyAny } from "./Adapters/Hmac";
import {
  WebhookError,
  activeWebhooksWithSecrets,
  assertHttpUrl,
  createWebhook,
  deleteWebhook,
  listWebhooks,
  markWebhookStatus,
  setWebhookActive,
} from "./Adapters/WebhookStore";

export { SIGNATURE_HEADER, WebhookError };
export type { WebhookView } from "./Adapters/WebhookStore";

/**
 * Facade singleton de `Webhooks`.
 *
 * Firma/verificación HMAC y almacén de suscripciones. Métodos arrow para no
 * perder `this` al pasarlos como callback.
 */
export class WebhooksFacade {
  static readonly instance = new WebhooksFacade();

  sign = (...args: Parameters<typeof sign>) => sign(...args);

  verify = (...args: Parameters<typeof verify>) => verify(...args);

  verifyAny = (...args: Parameters<typeof verifyAny>) => verifyAny(...args);

  assertHttpUrl = (value: string) => assertHttpUrl(value);

  list = (...args: Parameters<typeof listWebhooks>) => listWebhooks(...args);

  create = (...args: Parameters<typeof createWebhook>) =>
    createWebhook(...args);

  setActive = (...args: Parameters<typeof setWebhookActive>) =>
    setWebhookActive(...args);

  remove = (...args: Parameters<typeof deleteWebhook>) =>
    deleteWebhook(...args);

  activeWithSecrets = (...args: Parameters<typeof activeWebhooksWithSecrets>) =>
    activeWebhooksWithSecrets(...args);

  markStatus = (...args: Parameters<typeof markWebhookStatus>) =>
    markWebhookStatus(...args);
}

export const webhooks = WebhooksFacade.instance;
