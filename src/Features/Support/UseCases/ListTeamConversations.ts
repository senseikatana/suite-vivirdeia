import type {
  ConversationStatus,
  ConversationSummary,
} from "../Domain/Conversation";
import type { ConversationRepository } from "../Domain/Ports";

/** Conversaciones del equipo, con el último mensaje y el recuento. */
export function listTeamConversations(
  deps: { conversations: ConversationRepository },
  ownerId: string,
  status?: ConversationStatus | "all",
): Promise<ConversationSummary[]> {
  return deps.conversations.list(ownerId, status);
}
