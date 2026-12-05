import type { Locale } from "@/i18n";
import { asConversationStatus } from "../Domain/Conversation";
import { RateLimitError } from "../Domain/Errors";
import { wantsHuman } from "../Domain/HandoffRules";
import type { ConversationRepository } from "../Domain/Ports";
import type { SupportAssistant } from "../Domain/SupportAssistant";
import {
  toPublicConversation,
  type PublicConversation,
} from "./ConversationView";
import { escalateConversation } from "./EscalateConversation";

const MAX_MESSAGE_CHARS = 4_000;
const HOURLY_LIMIT = 30;

export interface PostVisitorMessageInput {
  id: string;
  content: string;
  locale?: Locale;
  brand?: string;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  /** Fuerza la derivación (botón «hablar con una persona»). */
  requestHuman?: boolean;
  /**
   * Reanuda un turno ya persistido: no vuelve a insertar el mensaje del
   * visitante ni consume cuota. Lo usa el `TelegramAgent` cuando reintenta
   * un update tras un fallo parcial (evita duplicar mensajes en Neon).
   */
  skipUserMessage?: boolean;
}

export interface PostVisitorMessageDeps {
  conversations: ConversationRepository;
  assistant: SupportAssistant;
}

/**
 * Añade un mensaje del visitante y, si la conversación sigue con el bot,
 * genera la respuesta con la base de conocimiento. Deriva a una persona si el
 * visitante la pide o si el asistente no encuentra la respuesta.
 */
export async function postVisitorMessage(
  deps: PostVisitorMessageDeps,
  input: PostVisitorMessageInput,
): Promise<PublicConversation | null> {
  const { conversations, assistant } = deps;
  const record = await conversations.get(input.id);
  if (!record) return null;

  const content = input.content.trim().slice(0, MAX_MESSAGE_CHARS);
  if (!content) return toPublicConversation(conversations, record);

  if (record.status === "closed")
    return toPublicConversation(conversations, record);

  if (
    input.name !== undefined ||
    input.email !== undefined ||
    input.phone !== undefined
  ) {
    await conversations.setVisitorContact(record.id, {
      name: input.name,
      email: input.email,
      phone: input.phone,
    });
  }

  if (!input.skipUserMessage) {
    const used = await conversations.recentUserMessageCount(record.id);
    if (used >= HOURLY_LIMIT) {
      throw new RateLimitError("rate_limited");
    }
    await conversations.addMessage(record.id, "user", content);
  }

  // Con una persona asignada (o esperándola) el bot no responde.
  if (record.status === "human" || record.status === "waiting") {
    const current = (await conversations.get(record.id)) ?? record;
    return toPublicConversation(conversations, current);
  }

  if (input.requestHuman) {
    await escalateConversation({ conversations }, record, "visitor_request");
    const current = (await conversations.get(record.id)) ?? record;
    return toPublicConversation(conversations, current, { handoff: true });
  }

  const history = await conversations.listMessages(record.id, 30);
  const messages = history.map((row) => ({
    role:
      row.role === "user"
        ? ("user" as const)
        : row.role === "assistant"
          ? ("assistant" as const)
          : ("human" as const),
    content: row.content,
  }));

  try {
    const result = await assistant.reply({
      ownerId: record.ownerId,
      messages,
      locale: input.locale,
      brand: input.brand,
    });

    if (result.reply) {
      await conversations.addMessage(record.id, "assistant", result.reply);
    }

    if (result.uncertain || wantsHuman(content)) {
      await escalateConversation(
        { conversations },
        record,
        "assistant_unknown",
      );
    }
  } catch (err) {
    console.error("[support] fallo del asistente", err);
    await escalateConversation({ conversations }, record, "assistant_error");
  }

  const current = (await conversations.get(record.id)) ?? record;
  return toPublicConversation(conversations, current, {
    handoff: asConversationStatus(current.status) !== "bot",
  });
}
