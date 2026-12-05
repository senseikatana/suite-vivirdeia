import type {
  ConversationMessageRecord,
  ConversationRecord,
} from "../Domain/Conversation";
import type { ChannelSender, ConversationRepository } from "../Domain/Ports";

export type TeamAction = "take" | "close" | "reopen" | "reply";

export interface ApplyTeamActionInput {
  ownerId: string;
  id: string;
  action: TeamAction;
  content?: string;
}

export type ApplyTeamActionResult =
  | {
      ok: true;
      conversation: ConversationRecord & {
        messages: ConversationMessageRecord[];
      };
    }
  | { ok: false; error: "not_found" | "empty" | "closed" };

export interface ApplyTeamActionDeps {
  conversations: ConversationRepository;
  sender: ChannelSender;
}

/**
 * Aplica una acción de la bandeja: tomar, cerrar, reabrir o responder.
 *
 * La autorización ya la ha hecho el controlador con `authorizeSupportAgent`;
 * aquí se comprueba la propiedad del dato y se aplican las transiciones.
 */
export async function applyTeamAction(
  deps: ApplyTeamActionDeps,
  input: ApplyTeamActionInput,
): Promise<ApplyTeamActionResult> {
  const { conversations, sender } = deps;
  const record = await conversations.get(input.id);
  if (!record || record.ownerId !== input.ownerId) {
    return { ok: false, error: "not_found" };
  }

  if (input.action === "take") {
    await conversations.setStatus(record.id, "human");
  } else if (input.action === "close") {
    await conversations.setStatus(record.id, "closed");
  } else if (input.action === "reopen") {
    await conversations.setStatus(record.id, "bot");
  } else {
    const text = input.content?.trim();
    if (!text) return { ok: false, error: "empty" };
    if (record.status === "closed") return { ok: false, error: "closed" };

    await conversations.addMessage(record.id, "human", text);
    if (record.status === "bot" || record.status === "waiting") {
      await conversations.setStatus(record.id, "human");
    }
    if (record.channel === "telegram") {
      await sender.send(record.externalId, text);
    }
  }

  const updated = (await conversations.get(record.id)) ?? record;
  const messages = await conversations.listMessages(record.id, 300);
  return { ok: true, conversation: { ...updated, messages } };
}
