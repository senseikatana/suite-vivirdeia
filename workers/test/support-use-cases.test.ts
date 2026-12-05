import { describe, expect, it } from "bun:test";
import type {
  ConversationMessageRecord,
  ConversationRecord,
  ConversationStatus,
  ConversationSummary,
  MessageRole,
} from "../../src/Features/Support/Domain/Conversation";
import type {
  ConversationRepository,
  FindOrCreateConversationInput,
  VisitorContactPatch,
} from "../../src/Features/Support/Domain/Ports";
import type {
  SupportAssistant,
  SupportAssistantInput,
  SupportReply,
} from "../../src/Features/Support/Domain/SupportAssistant";
import { RateLimitError } from "../../src/Features/Support/Domain/Errors";
import { authorizeSupportAgent } from "../../src/Features/Support/UseCases/AuthorizeSupportAgent";
import { ingestTelegramMessage } from "../../src/Features/Support/UseCases/IngestTelegramMessage";
import { postVisitorMessage } from "../../src/Features/Support/UseCases/PostVisitorMessage";
import { applyTeamAction } from "../../src/Features/Support/UseCases/ApplyTeamAction";

class InMemoryConversationRepository implements ConversationRepository {
  conversations: ConversationRecord[] = [];
  messages: ConversationMessageRecord[] = [];
  ownerId: string | null = "owner-1";
  private seq = 0;

  private id(prefix: string): string {
    this.seq += 1;
    return `${prefix}-${this.seq}`;
  }

  async findOrCreate(
    input: FindOrCreateConversationInput,
  ): Promise<ConversationRecord> {
    const existing = this.conversations.find(
      (c) =>
        c.ownerId === input.ownerId &&
        c.channel === input.channel &&
        c.externalId === input.externalId &&
        c.status !== "closed",
    );
    if (existing) return existing;

    const now = new Date();
    const record: ConversationRecord = {
      id: this.id("conv"),
      ownerId: input.ownerId,
      channel: input.channel,
      externalId: input.externalId,
      visitorName: input.visitorName ?? null,
      visitorEmail: input.visitorEmail ?? null,
      visitorPhone: input.visitorPhone ?? null,
      status: "bot",
      handoffReason: null,
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now,
    };
    this.conversations.push(record);
    return record;
  }

  async get(id: string): Promise<ConversationRecord | null> {
    return this.conversations.find((c) => c.id === id) ?? null;
  }

  async listMessages(
    conversationId: string,
    limit = 100,
  ): Promise<ConversationMessageRecord[]> {
    return this.messages
      .filter((m) => m.conversationId === conversationId)
      .slice(0, limit);
  }

  async addMessage(
    conversationId: string,
    role: MessageRole,
    content: string,
  ): Promise<ConversationMessageRecord> {
    const message: ConversationMessageRecord = {
      id: this.id("msg"),
      conversationId,
      role,
      content,
      createdAt: new Date(),
    };
    this.messages.push(message);
    const conversation = this.conversations.find(
      (c) => c.id === conversationId,
    );
    if (conversation) conversation.lastMessageAt = message.createdAt;
    return message;
  }

  async setStatus(
    id: string,
    status: ConversationStatus,
    reason?: string | null,
  ): Promise<void> {
    const conversation = this.conversations.find((c) => c.id === id);
    if (!conversation) return;
    conversation.status = status;
    conversation.handoffReason =
      status === "waiting" || status === "human" ? (reason ?? null) : null;
  }

  async setVisitorContact(
    id: string,
    contact: VisitorContactPatch,
  ): Promise<void> {
    const conversation = this.conversations.find((c) => c.id === id);
    if (!conversation) return;
    if (contact.name !== undefined)
      conversation.visitorName = contact.name?.trim() || null;
    if (contact.email !== undefined)
      conversation.visitorEmail = contact.email?.trim() || null;
    if (contact.phone !== undefined)
      conversation.visitorPhone = contact.phone?.trim() || null;
  }

  async list(
    ownerId: string,
    status?: ConversationStatus | "all",
  ): Promise<ConversationSummary[]> {
    return this.conversations
      .filter(
        (c) =>
          c.ownerId === ownerId &&
          (!status || status === "all" || c.status === status),
      )
      .map((c) => ({
        ...c,
        preview:
          [...this.messages].reverse().find((m) => m.conversationId === c.id)
            ?.content ?? null,
        messageCount: this.messages.filter((m) => m.conversationId === c.id)
          .length,
      }));
  }

  async recentUserMessageCount(conversationId: string): Promise<number> {
    return this.messages.filter(
      (m) => m.conversationId === conversationId && m.role === "user",
    ).length;
  }

  async resolveOwner(): Promise<string | null> {
    return this.ownerId;
  }
}

class FakeAssistant implements SupportAssistant {
  calls: SupportAssistantInput[] = [];
  constructor(
    private readonly result: SupportReply = {
      reply: "Respuesta del asistente",
      docs: [],
      uncertain: false,
    },
  ) {}

  async reply(input: SupportAssistantInput): Promise<SupportReply> {
    this.calls.push(input);
    return this.result;
  }
}

async function setup(status: ConversationStatus = "bot") {
  const conversations = new InMemoryConversationRepository();
  const record = await conversations.findOrCreate({
    ownerId: "owner-1",
    channel: "web",
    externalId: "visitor-1",
    visitorName: "Ana",
  });
  await conversations.setStatus(record.id, status);
  return { conversations, record };
}

describe("casos de uso de Support", () => {
  it("responde como bot y persiste los dos mensajes", async () => {
    const { conversations, record } = await setup();
    const assistant = new FakeAssistant();

    const result = await postVisitorMessage(
      { conversations, assistant },
      { id: record.id, content: "¿Cuánto cuesta?" },
    );

    expect(result?.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(assistant.calls).toHaveLength(1);
    expect(assistant.calls[0]?.messages.at(-1)?.content).toBe(
      "¿Cuánto cuesta?",
    );
  });

  it("deriva a una persona si el asistente no está seguro", async () => {
    const { conversations, record } = await setup();
    const assistant = new FakeAssistant({
      reply: "No tengo esa información.",
      docs: [],
      uncertain: true,
    });

    const result = await postVisitorMessage(
      { conversations, assistant },
      { id: record.id, content: "¿Tenéis oficina en Madrid?" },
    );

    expect(result?.status).toBe("waiting");
    expect(result?.handoff).toBe(true);
    expect(result?.messages.some((m) => m.role === "system")).toBe(true);
  });

  it("deriva si el visitante pide una persona", async () => {
    const { conversations, record } = await setup();
    const assistant = new FakeAssistant();

    const result = await postVisitorMessage(
      { conversations, assistant },
      {
        id: record.id,
        content: "Quiero hablar con una persona",
        requestHuman: true,
      },
    );

    expect(result?.status).toBe("waiting");
    expect(result?.handoff).toBe(true);
    expect(assistant.calls).toHaveLength(0);
  });

  it("respeta el límite de 30 mensajes por hora", async () => {
    const { conversations, record } = await setup();
    for (let i = 0; i < 30; i++) {
      await conversations.addMessage(record.id, "user", `mensaje ${i}`);
    }

    await expect(
      postVisitorMessage(
        { conversations, assistant: new FakeAssistant() },
        { id: record.id, content: "otro" },
      ),
    ).rejects.toBeInstanceOf(RateLimitError);
  });

  it("reanuda un turno de Telegram sin duplicar el mensaje", async () => {
    const { conversations, record } = await setup();
    record.channel = "telegram";
    record.externalId = "42";
    await conversations.setStatus(record.id, "bot");
    await conversations.addMessage(record.id, "user", "Hola");
    await conversations.addMessage(record.id, "assistant", "¿En qué te ayudo?");
    // Fechas deterministas: la respuesta es posterior al mensaje del usuario.
    conversations.messages[0]!.createdAt = new Date(Date.now() - 1_000);
    conversations.messages[1]!.createdAt = new Date();
    const assistant = new FakeAssistant();

    const result = await ingestTelegramMessage(
      { conversations, assistant },
      {
        ownerId: "owner-1",
        from: record.externalId,
        name: "Ana",
        text: "Hola",
        attempt: 2,
      },
    );

    expect(result.reply).toBe("¿En qué te ayudo?");
    expect(result.resumed).toBe(true);
    expect(assistant.calls).toHaveLength(0);
  });

  it("autoriza por allowlist, por dueño y deniega al resto", async () => {
    const { conversations } = await setup();

    const allow = ["soporte@example.com"];
    expect(
      await authorizeSupportAgent(
        { conversations },
        {
          user: { id: "u-2", email: "soporte@example.com" },
          allowEmails: allow,
        },
      ),
    ).toBe(true);
    expect(
      await authorizeSupportAgent(
        { conversations },
        {
          user: { id: "owner-1", email: "otro@example.com" },
          allowEmails: allow,
        },
      ),
    ).toBe(true);
    expect(
      await authorizeSupportAgent(
        { conversations },
        {
          user: { id: "u-3", email: "intruso@example.com" },
          allowEmails: allow,
        },
      ),
    ).toBe(false);
  });

  it("responde como persona y envía por el canal de Telegram", async () => {
    const { conversations, record } = await setup();
    record.channel = "telegram";
    record.externalId = "42";
    const sent: { chatId: string; text: string }[] = [];

    const result = await applyTeamAction(
      {
        conversations,
        sender: {
          async send(externalId, text) {
            sent.push({ chatId: externalId, text });
            return true;
          },
        },
      },
      {
        ownerId: "owner-1",
        id: record.id,
        action: "reply",
        content: "Te respondo yo mismo.",
      },
    );

    expect(result.ok).toBe(true);
    expect(sent).toEqual([{ chatId: "42", text: "Te respondo yo mismo." }]);
    if (result.ok) {
      expect(result.conversation.status).toBe("human");
      expect(result.conversation.messages.at(-1)?.role).toBe("human");
    }
  });
});
