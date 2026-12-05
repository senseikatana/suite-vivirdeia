import type { Locale } from "@/i18n";
import { asConversationStatus } from "../Domain/Conversation";
import type { ConversationRepository } from "../Domain/Ports";
import type { SupportAssistant } from "../Domain/SupportAssistant";
import { planTelegramRetry } from "../Domain/TelegramAgentState";
import type { TelegramTurnResult } from "./ConversationView";
import { postVisitorMessage } from "./PostVisitorMessage";

const MAX_MESSAGE_CHARS = 4_000;

export interface IngestTelegramMessageInput {
  ownerId: string;
  /** `chat_id` de Telegram. */
  from: string;
  name: string | null;
  text: string;
  locale?: Locale;
  brand?: string;
  /** Intento actual (1 = primera ejecución). */
  attempt?: number;
}

export interface IngestTelegramMessageDeps {
  conversations: ConversationRepository;
  assistant: SupportAssistant;
}

/**
 * Entrante de Telegram: guarda, responde y deriva igual que la web.
 *
 * No envía nada a Telegram: devuelve el texto para que el `TelegramAgent` lo
 * envíe con reintentos propios. En reintentos (`attempt > 1`) reanuda el turno
 * en vez de duplicar el mensaje del visitante.
 */
export async function ingestTelegramMessage(
  deps: IngestTelegramMessageDeps,
  input: IngestTelegramMessageInput,
): Promise<TelegramTurnResult> {
  const { conversations } = deps;
  const record = await conversations.findOrCreate({
    ownerId: input.ownerId,
    channel: "telegram",
    externalId: input.from,
    visitorName: input.name,
  });

  const content = input.text.trim().slice(0, MAX_MESSAGE_CHARS);
  const attempt = Math.max(1, input.attempt ?? 1);
  const before = await conversations.listMessages(record.id, 200);
  const beforeIds = new Set(before.map((message) => message.id));

  let skipUserMessage = false;

  const plan = planTelegramRetry(before, content, attempt);
  if (plan.action === "complete") {
    const status = asConversationStatus(record.status);
    return {
      conversationId: record.id,
      status,
      handoff: status !== "bot",
      reply: status === "closed" ? null : plan.reply,
      resumed: true,
    };
  }
  if (plan.action === "resume") {
    skipUserMessage = true;
  }

  const conversation = await postVisitorMessage(deps, {
    id: record.id,
    content,
    locale: input.locale,
    brand: input.brand,
    skipUserMessage,
  });

  const messages = conversation?.messages ?? [];
  const newReply = messages
    .filter(
      (message) => message.role === "assistant" && !beforeIds.has(message.id),
    )
    .at(-1);

  // En reanudaciones la respuesta pudo crearse en el intento anterior.
  const lastUserIndex = messages.map((m) => m.role).lastIndexOf("user");
  const resumedReply = skipUserMessage
    ? messages
        .slice(lastUserIndex + 1)
        .filter((message) => message.role === "assistant")
        .at(-1)
    : undefined;

  const status = asConversationStatus(conversation?.status ?? record.status);
  return {
    conversationId: record.id,
    status,
    handoff: status !== "bot",
    // Una conversación cerrada no debe reenviar respuestas antiguas.
    reply:
      status === "closed"
        ? null
        : (newReply?.content ?? resumedReply?.content ?? null),
    resumed: Boolean(resumedReply),
  };
}
