import type { ConversationRepository } from "../Domain/Ports";
import {
  isSupportAgentEmail,
  type parseSupportAgentEmails,
} from "../Domain/SupportAgentPolicy";

/**
 * Autoriza a un usuario de la sesión para usar la bandeja.
 *
 * `resolveSupportOwner` sigue siendo la fuente de propiedad de los datos; aquí
 * solo se compara con el usuario autenticado, nunca se usa como identidad.
 */
export async function authorizeSupportAgent(
  deps: { conversations: ConversationRepository },
  input: {
    user: { id: string; email: string };
    allowEmails: ReturnType<typeof parseSupportAgentEmails>;
  },
): Promise<boolean> {
  if (isSupportAgentEmail(input.user.email, input.allowEmails)) return true;
  const ownerId = await deps.conversations.resolveOwner();
  return Boolean(ownerId && input.user.id === ownerId);
}
