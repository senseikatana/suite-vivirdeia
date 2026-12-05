import type { ConversationRepository } from "../Domain/Ports";

/** Dueño de los datos: `SUPPORT_OWNER_EMAIL` o la cuenta más antigua. */
export function resolveSupportOwner(
  deps: { conversations: ConversationRepository },
  email?: string,
): Promise<string | null> {
  return deps.conversations.resolveOwner(email);
}
