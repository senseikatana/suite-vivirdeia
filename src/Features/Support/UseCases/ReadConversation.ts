import type { ConversationRepository } from "../Domain/Ports";
import {
  toPublicConversation,
  type PublicConversation,
} from "./ConversationView";

/** Lee una conversación pública por id (el uuid hace de token). */
export async function readConversation(
  deps: { conversations: ConversationRepository },
  id: string,
): Promise<PublicConversation | null> {
  const record = await deps.conversations.get(id);
  if (!record) return null;
  return toPublicConversation(deps.conversations, record);
}
