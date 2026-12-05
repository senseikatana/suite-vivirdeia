import type {
  ConversationMessageRecord,
  ConversationRecord,
} from "../Domain/Conversation";
import type { ConversationRepository } from "../Domain/Ports";

export interface TeamConversationDetail extends ConversationRecord {
  messages: ConversationMessageRecord[];
}

/** Lee una conversación solo si pertenece al dueño de los datos. */
export async function getTeamConversation(
  deps: { conversations: ConversationRepository },
  input: { ownerId: string; id: string },
): Promise<TeamConversationDetail | null> {
  const record = await deps.conversations.get(input.id);
  if (!record || record.ownerId !== input.ownerId) return null;
  const messages = await deps.conversations.listMessages(record.id, 300);
  return { ...record, messages };
}
