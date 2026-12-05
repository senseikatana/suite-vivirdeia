import type { ConversationRepository } from "../Domain/Ports";
import {
  toPublicConversation,
  type PublicConversation,
} from "./ConversationView";

export async function openConversation(
  deps: { conversations: ConversationRepository },
  input: {
    ownerId: string;
    externalId: string;
    channel?: "web" | "telegram";
    name?: string | null;
    email?: string | null;
    phone?: string | null;
  },
): Promise<PublicConversation> {
  const record = await deps.conversations.findOrCreate({
    ownerId: input.ownerId,
    channel: input.channel ?? "web",
    externalId: input.externalId,
    visitorName: input.name ?? null,
    visitorEmail: input.email ?? null,
    visitorPhone: input.phone ?? null,
  });
  return toPublicConversation(deps.conversations, record);
}
