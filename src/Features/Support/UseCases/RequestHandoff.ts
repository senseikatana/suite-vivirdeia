import type { ConversationRepository } from "../Domain/Ports";
import {
  toPublicConversation,
  type PublicConversation,
} from "./ConversationView";
import { escalateConversation } from "./EscalateConversation";

export interface RequestHandoffInput {
  id: string;
  reason?: string;
  name?: string;
  email?: string;
}

/**
 * Deriva una conversación a una persona y actualiza, si llegan, los datos de
 * contacto del visitante. El uuid de la conversación hace de token público.
 */
export async function requestHandoff(
  deps: { conversations: ConversationRepository },
  input: RequestHandoffInput,
): Promise<PublicConversation | null> {
  const { conversations } = deps;
  const record = await conversations.get(input.id);
  if (!record) return null;

  if (input.name !== undefined || input.email !== undefined) {
    await conversations.setVisitorContact(record.id, {
      name: input.name,
      email: input.email,
    });
  }

  await escalateConversation(
    { conversations },
    record,
    input.reason ?? "visitor_request",
  );

  const current = (await conversations.get(record.id)) ?? record;
  return toPublicConversation(conversations, current, { handoff: true });
}
