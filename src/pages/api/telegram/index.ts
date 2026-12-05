import { Hono } from "hono";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/Platform/Env/Env";
import {
  handleTelegramMessage,
  MAX_TELEGRAM_BODY_BYTES,
  MAX_TELEGRAM_UPDATES,
  parseTelegramUpdates,
  resolveSupportOwnerId,
  sendTelegramText,
  TELEGRAM_HANDOFF_NOTICE,
  telegramUpdatePayload,
  verifyTelegramSecret,
} from "@/Features/Support";
import {
  dispatchTelegramUpdate,
  hasTelegramAgent,
} from "@/Features/Support/Adapters/Telegram/Dispatch";

const LOCALE = "es";
const BRAND = "el equipo";

/** Aviso único (por isolate) si falta el secreto: evita inundar los logs. */
let warnedMissingSecret = false;

function warnMissingSecret(): void {
  if (warnedMissingSecret) return;
  warnedMissingSecret = true;
  console.error(
    "[telegram] TELEGRAM_WEBHOOK_SECRET no está configurado: se rechazan " +
      "todos los webhooks (fail-closed). Configúralo con " +
      "`wrangler secret put TELEGRAM_WEBHOOK_SECRET`.",
  );
}

function createApp() {
  const app = new Hono<{ Bindings: ServerEnv }>();

  // Webhook de Telegram: una actualización por POST.
  app.post("/api/telegram", async (c) => {
    // Fail-closed: sin secreto no hay verificación posible y se rechaza.
    if (!c.env.TELEGRAM_WEBHOOK_SECRET) {
      warnMissingSecret();
      return c.text("forbidden", 403);
    }

    const header = c.req.header("x-telegram-bot-api-secret-token") ?? null;
    if (!verifyTelegramSecret(c.env, header)) {
      return c.text("forbidden", 403);
    }

    // Tope de cuerpo: leemos texto y medimos bytes antes de parsear para no
    // aceptar payloads gigantes (DoS por memoria/CPU).
    const raw = await c.req.text();
    if (new TextEncoder().encode(raw).length > MAX_TELEGRAM_BODY_BYTES) {
      return c.text("payload too large", 413);
    }

    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      return c.text("invalid json", 400);
    }

    // La deduplicación es durable y vive en el Agent, no en este proceso.
    const messages = parseTelegramUpdates(payload);
    if (messages.length > MAX_TELEGRAM_UPDATES) {
      return c.text("too many updates", 413);
    }
    if (messages.length === 0) return c.text("ok", 200);

    const ownerId = await resolveSupportOwnerId(c.env);
    if (!ownerId) return c.text("ok", 200);

    // Camino de producción: encola en el Agent por chat y responde 200 en
    // cuanto el update queda persistido. Si el Agent falla, devolvemos 500
    // para que Telegram reintente (la dedupe evitará duplicados).
    if (hasTelegramAgent()) {
      try {
        for (const message of messages) {
          await dispatchTelegramUpdate(
            c.env,
            telegramUpdatePayload(message, {
              ownerId,
              locale: LOCALE,
              brand: BRAND,
            }),
          );
        }
      } catch (err) {
        console.error("[telegram] no se pudo encolar el update", err);
        return c.text("retry", 500);
      }
      return c.text("ok", 200);
    }

    // Runtime Node (astro dev / build local): sin Durable Objects se procesa
    // en línea, igual que antes de introducir el Agent.
    for (const message of messages) {
      try {
        const result = await handleTelegramMessage(c.env, {
          ownerId,
          from: message.chatId,
          name: message.name,
          text: message.text,
          locale: LOCALE,
          brand: BRAND,
        });
        if (result.reply) {
          await sendTelegramText(c.env, message.chatId, result.reply);
        } else if (result.status === "waiting") {
          await sendTelegramText(
            c.env,
            message.chatId,
            TELEGRAM_HANDOFF_NOTICE,
          );
        }
      } catch (err) {
        console.error("[telegram] no se pudo procesar el mensaje", err);
      }
    }

    return c.text("ok", 200);
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp().fetch(request, getEnv(locals));
