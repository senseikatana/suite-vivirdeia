import type {
  ConversationRecord,
  ConversationStatus,
} from "../Domain/Conversation";
import type { ConversationRepository } from "../Domain/Ports";

/**
 * Marca la conversación como pendiente de una persona.
 *
 * Es idempotente: si ya está esperando o asignada, no duplica el aviso.
 */
export async function escalateConversation(
  deps: { conversations: ConversationRepository },
  record: ConversationRecord,
  reason: string,
): Promise<void> {
  const status = record.status as ConversationStatus;
  if (status === "waiting" || status === "human") return;
  await deps.conversations.setStatus(record.id, "waiting", reason);
  await deps.conversations.addMessage(
    record.id,
    "system",
    "Conversación derivada al equipo.",
  );
}
