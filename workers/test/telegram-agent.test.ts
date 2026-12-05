import { afterEach, describe, expect, it } from "bun:test";
import {
  PREVIEW_CHARS,
  applyDuplicateUpdate,
  applyIncomingMessage,
  applyTurnError,
  applyTurnResult,
  createTelegramAgentState,
  planTelegramRetry,
  previewText,
} from "../../src/Features/Support/Domain/TelegramAgentState";
import {
  telegramAgentName,
  telegramUpdatePayload,
} from "../../src/Features/Support/Adapters/Telegram/Contract";
import {
  sendTelegramTextStrict,
  TelegramSendError,
} from "../../src/Features/Support/Adapters/Telegram/Channel";
import type { IncomingTelegramMessage } from "../../src/Features/Support/Adapters/Telegram/Updates";
import type { ServerEnv } from "../../src/Platform/Env/Env";

const message: IncomingTelegramMessage = {
  chatId: "42",
  fromId: "7",
  name: "Ana",
  username: "ana",
  text: "¿Cuánto cuesta?",
  id: "100",
};

describe("estado del TelegramAgent", () => {
  it("nace vacío y sin dueño", () => {
    expect(createTelegramAgentState("42")).toMatchObject({
      chatId: "42",
      ownerId: null,
      acceptedMessages: 0,
      duplicates: 0,
      status: "unknown",
      pendingHandoff: false,
    });
  });

  it("acepta un mensaje y guarda cursor, fecha y extracto", () => {
    const next = applyIncomingMessage(
      createTelegramAgentState(),
      message,
      "owner-1",
      1234,
    );

    expect(next).toMatchObject({
      chatId: "42",
      ownerId: "owner-1",
      acceptedMessages: 1,
      duplicates: 0,
      lastUpdateId: "100",
      lastMessageAt: 1234,
      lastMessagePreview: "¿Cuánto cuesta?",
      lastError: null,
    });
  });

  it("un duplicado no incrementa mensajes aceptados", () => {
    const first = applyIncomingMessage(
      createTelegramAgentState(),
      message,
      "owner-1",
    );
    const retry = applyDuplicateUpdate(first, "100");

    expect(retry.acceptedMessages).toBe(1);
    expect(retry.duplicates).toBe(1);
    expect(retry.lastUpdateId).toBe("100");
    expect(retry.lastMessageAt).toBe(first.lastMessageAt);
  });

  it("el resultado del turno refleja estado y handoff", () => {
    const next = applyTurnResult(createTelegramAgentState(), {
      conversationId: "conv-1",
      status: "waiting",
      handoff: true,
      reply: "Te paso con una persona.",
    });

    expect(next).toMatchObject({
      conversationId: "conv-1",
      status: "waiting",
      pendingHandoff: true,
      lastReplyAt: expect.any(Number),
    });
  });

  it("un turno sin respuesta no actualiza lastReplyAt", () => {
    const base = createTelegramAgentState();
    const next = applyTurnResult(base, {
      conversationId: "conv-1",
      status: "bot",
      handoff: false,
      reply: null,
    });

    expect(next.lastReplyAt).toBeNull();
  });

  it("el error se recorta y no rompe el estado", () => {
    const next = applyTurnError(
      createTelegramAgentState(),
      new Error("x".repeat(900)),
    );
    expect(next.lastError).toHaveLength(500);
  });
});

describe("planTelegramRetry", () => {
  const t0 = new Date("2026-01-01T10:00:00Z");
  const t1 = new Date("2026-01-01T10:01:00Z");

  it("el primer intento siempre procesa", () => {
    expect(
      planTelegramRetry(
        [{ role: "user", content: "hola", createdAt: t0 }],
        "hola",
        1,
      ),
    ).toEqual({ action: "process" });
  });

  it("si ya hay respuesta para este mensaje, solo reenvía", () => {
    expect(
      planTelegramRetry(
        [
          { role: "user", content: "hola", createdAt: t0 },
          { role: "assistant", content: "buenas", createdAt: t1 },
        ],
        "hola",
        2,
      ),
    ).toEqual({ action: "complete", reply: "buenas" });
  });

  it("si el usuario está persistido pero falta respuesta, reanuda", () => {
    expect(
      planTelegramRetry(
        [
          { role: "user", content: "antes", createdAt: t0 },
          { role: "assistant", content: "respuesta vieja", createdAt: t1 },
          { role: "user", content: "hola", createdAt: t1 },
        ],
        "hola",
        2,
      ),
    ).toEqual({ action: "resume" });
  });

  it("una respuesta antigua no se confunde con el turno actual", () => {
    expect(
      planTelegramRetry(
        [
          { role: "user", content: "antes", createdAt: t0 },
          { role: "assistant", content: "respuesta vieja", createdAt: t1 },
        ],
        "mensaje nuevo",
        2,
      ),
    ).toEqual({ action: "process" });
  });
});

describe("previewText", () => {
  it("normaliza espacios", () => {
    expect(previewText("  hola\n\n  mundo  ")).toBe("hola mundo");
  });

  it("recorta con elipsis", () => {
    const text = previewText("a".repeat(PREVIEW_CHARS + 20));
    expect(text).toHaveLength(PREVIEW_CHARS);
    expect(text.endsWith("…")).toBe(true);
  });
});

describe("contrato webhook → Agent", () => {
  it("una instancia por chat con prefijo estable", () => {
    expect(telegramAgentName("42")).toBe("tg:42");
    expect(telegramAgentName("-100123")).toBe("tg:-100123");
  });

  it("serializa solo campos del mensaje y del owner resuelto", () => {
    expect(
      telegramUpdatePayload(message, {
        ownerId: "owner-1",
        locale: "es",
        brand: "el equipo",
      }),
    ).toEqual({
      updateId: "100",
      chatId: "42",
      fromId: "7",
      name: "Ana",
      text: "¿Cuánto cuesta?",
      ownerId: "owner-1",
      locale: "es",
      brand: "el equipo",
    });
  });
});

describe("sendTelegramTextStrict", () => {
  const env = { TELEGRAM_BOT_TOKEN: "token" } as ServerEnv;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("reintenta errores transitorios (5xx)", async () => {
    globalThis.fetch = (() =>
      Promise.resolve(
        new Response("boom", { status: 503 }),
      )) as unknown as typeof fetch;

    await expect(
      sendTelegramTextStrict(env, "42", "hola"),
    ).rejects.toMatchObject({ retryable: true, status: 503 });
    await expect(
      sendTelegramTextStrict(env, "42", "hola"),
    ).rejects.toBeInstanceOf(TelegramSendError);
  });

  it("no reintenta 4xx", async () => {
    globalThis.fetch = (() =>
      Promise.resolve(
        new Response("bad", { status: 400 }),
      )) as unknown as typeof fetch;

    await expect(
      sendTelegramTextStrict(env, "42", "hola"),
    ).rejects.toMatchObject({
      retryable: false,
      status: 400,
    });
  });

  it("sin token falla sin reintentos", async () => {
    await expect(
      sendTelegramTextStrict({} as ServerEnv, "42", "hola"),
    ).rejects.toMatchObject({ retryable: false });
  });
});
