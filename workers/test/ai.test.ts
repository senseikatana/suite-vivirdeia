import { describe, expect, it } from "bun:test";
import { buildCapability, extractJson, AIJSONError } from "../src/lib/ai";
import type { ProviderDriver } from "../src/lib/ai";
import type { ChatMessage } from "../src/lib/types";

/** Driver fake que devuelve respuestas en cola y registra las llamadas. */
function fakeDriver(responses: string[]): ProviderDriver & { calls: number } {
  let i = 0;
  const driver = {
    provider: "openai" as const,
    calls: 0,
    async complete(_messages: ChatMessage[]) {
      driver.calls++;
      const text = responses[Math.min(i, responses.length - 1)]!;
      i++;
      return { text, model: "fake" };
    },
  };
  return driver;
}

describe("extractJson", () => {
  it("parsea JSON directo", () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
  });

  it("limpia fences de markdown", () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it("extrae JSON incrustado en texto", () => {
    expect(extractJson('Aquí tienes: {"a":1} — listo')).toEqual({ a: 1 });
  });

  it("extrae arrays", () => {
    expect(extractJson('[{"a":1},{"b":2}]')).toEqual([{ a: 1 }, { b: 2 }]);
  });

  it("respeta llaves dentro de strings", () => {
    expect(extractJson('{"nota":"llave } dentro","a":1}')).toEqual({
      nota: "llave } dentro",
      a: 1,
    });
  });

  it("devuelve undefined si no hay JSON", () => {
    expect(extractJson("texto sin json")).toBeUndefined();
  });
});

describe("complete()", () => {
  it("normaliza la respuesta del driver", async () => {
    const ai = buildCapability(fakeDriver(['{"ok":true}']));
    const res = await ai.complete([{ role: "user", content: "hola" }]);
    expect(res.text).toBe('{"ok":true}');
    expect(res.provider).toBe("openai");
    expect(res.model).toBe("fake");
  });
});

describe("completeJson()", () => {
  it("devuelve el objeto parseado", async () => {
    const ai = buildCapability(fakeDriver(['{"ok":true}']));
    const result = await ai.completeJson<{ ok: boolean }>([
      { role: "user", content: "hola" },
    ]);
    expect(result).toEqual({ ok: true });
  });

  it("reintenta con feedback correctivo y tiene éxito", async () => {
    const driver = fakeDriver(["no soy json", '{"ok":true}']);
    const ai = buildCapability(driver);
    const result = await ai.completeJson<{ ok: boolean }>(
      [{ role: "user", content: "hola" }],
      {
        maxRetries: 1,
      },
    );
    expect(result).toEqual({ ok: true });
    expect(driver.calls).toBe(2);
  });

  it("lanza AIJSONError si persiste el fallo", async () => {
    const driver = fakeDriver(["basura"]);
    const ai = buildCapability(driver);
    await expect(
      ai.completeJson([{ role: "user", content: "hola" }], { maxRetries: 1 }),
    ).rejects.toBeInstanceOf(AIJSONError);
    expect(driver.calls).toBe(2);
  });

  it("respeta expectedShape en el mensaje de refuerzo", async () => {
    let captured: ChatMessage[] = [];
    const driver: ProviderDriver = {
      provider: "openai",
      async complete(messages: ChatMessage[]) {
        captured = messages;
        return { text: '{"ok":true}', model: "fake" };
      },
    };
    await buildCapability(driver).completeJson(
      [{ role: "user", content: "hola" }],
      {
        expectedShape: "{ ok: boolean }",
      },
    );
    expect(captured.some((m) => m.content.includes("{ ok: boolean }"))).toBe(
      true,
    );
  });
});
