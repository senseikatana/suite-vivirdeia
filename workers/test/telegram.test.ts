import { describe, expect, it } from "bun:test";
import { telegramLink } from "../../src/Features/Support/Adapters/Telegram/Channel";
import {
  parseTelegramUpdates,
  verifyTelegramSecret,
} from "../../src/Features/Support/Adapters/Telegram/Updates";
import type { ServerEnv } from "../../src/Platform/Env/Env";

/**
 * Nota: los topes del webhook (cuerpo ~1 MB y 100 updates por petición) viven
 * en el handler Hono (`src/pages/api/telegram/index.ts`) con las constantes
 * `MAX_TELEGRAM_BODY_BYTES` / `MAX_TELEGRAM_UPDATES`; se cubren por integración,
 * no aquí.
 */
const baseEnv = {
  TELEGRAM_WEBHOOK_SECRET: "s3cr3t",
  TELEGRAM_PUBLIC_USERNAME: "@MiSuiteBot",
} as unknown as ServerEnv;

describe("parseTelegramUpdates", () => {
  it("extrae el texto y el chat de una actualización", () => {
    const [message] = parseTelegramUpdates({
      update_id: 10,
      message: {
        message_id: 1,
        from: { id: 42, first_name: "Ana", last_name: "Pérez" },
        chat: { id: 42 },
        text: "  ¿Cuánto cuesta? ",
      },
    });
    expect(message).toEqual({
      chatId: "42",
      fromId: "42",
      name: "Ana Pérez",
      username: null,
      text: "¿Cuánto cuesta?",
      id: "10",
    });
  });

  it("convierte /start en un saludo", () => {
    const [message] = parseTelegramUpdates({
      update_id: 11,
      message: { chat: { id: 7 }, text: "/start promo" },
    });
    expect(message?.text).toBe("Hola");
  });

  it("ignora otros comandos y actualizaciones sin texto", () => {
    expect(
      parseTelegramUpdates({
        update_id: 12,
        message: { chat: { id: 7 }, text: "/help" },
      }),
    ).toHaveLength(0);
    expect(
      parseTelegramUpdates({
        update_id: 13,
        message: { chat: { id: 7 }, sticker: {} },
      }),
    ).toHaveLength(0);
  });

  it("acepta un array de getUpdates", () => {
    const messages = parseTelegramUpdates([
      { update_id: 1, message: { chat: { id: 1 }, text: "uno" } },
      { update_id: 2, message: { chat: { id: 2 }, text: "dos" } },
    ]);
    expect(messages.map((m) => m.text)).toEqual(["uno", "dos"]);
  });
});

describe("verifyTelegramSecret", () => {
  it("acepta el secreto correcto y rechaza el resto", () => {
    expect(verifyTelegramSecret(baseEnv, "s3cr3t")).toBe(true);
    expect(verifyTelegramSecret(baseEnv, "otro")).toBe(false);
    expect(verifyTelegramSecret(baseEnv, null)).toBe(false);
  });

  it("sin secreto configurado rechaza siempre (fail-closed)", () => {
    const env = {} as ServerEnv;
    expect(verifyTelegramSecret(env, null)).toBe(false);
  });

  it("con cabecera pero sin secreto configurado también rechaza", () => {
    const env = {} as ServerEnv;
    expect(verifyTelegramSecret(env, "s3cr3t")).toBe(false);
  });

  it("rechaza una cabecera ausente aunque haya secreto", () => {
    expect(verifyTelegramSecret(baseEnv, null)).toBe(false);
  });
});

describe("telegramLink", () => {
  it("normaliza el @ del usuario", () => {
    expect(telegramLink(baseEnv)).toBe("https://t.me/MiSuiteBot");
  });

  it("devuelve null sin usuario", () => {
    expect(telegramLink({} as ServerEnv)).toBeNull();
  });
});
