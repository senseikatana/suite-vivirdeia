import {
  asConversationStatus,
  isHandoff,
  type ConversationMessageRecord,
  type ConversationRecord,
  type ConversationStatus,
} from "../Domain/Conversation";

export interface PublicMessage {
  id: string;
  role: string;
  content: string;
  createdAt: string;
}

export interface PublicConversation {
  id: string;
  channel: string;
  status: ConversationStatus;
  visitorName: string | null;
  visitorEmail: string | null;
  handoffReason: string | null;
  messages: PublicMessage[];
  /** El mensaje ha derivado a una persona. */
  handoff: boolean;
}

/** Resultado de un turno de Telegram, ya persistido en Neon. */
export interface TelegramTurnResult {
  conversationId: string;
  status: ConversationStatus;
  /** La conversación requiere (o ya tiene) una persona del equipo. */
  handoff: boolean;
  /** Texto a enviar por Telegram, si el turno generó respuesta. */
  reply: string | null;
  /** El turno se resolvió en un intento anterior; solo faltaba reenviarlo. */
  resumed: boolean;
}

export interface PublicConversationDeps {
  listMessages(
    conversationId: string,
    limit?: number,
  ): Promise<ConversationMessageRecord[]>;
}

export async function toPublicConversation(
  deps: PublicConversationDeps,
  record: ConversationRecord,
  extra: { handoff?: boolean } = {},
): Promise<PublicConversation> {
  const rows = await deps.listMessages(record.id, 200);
  return {
    id: record.id,
    channel: record.channel,
    status: asConversationStatus(record.status),
    visitorName: record.visitorName,
    visitorEmail: record.visitorEmail,
    handoffReason: record.handoffReason,
    messages: rows.map((row) => ({
      id: row.id,
      role: row.role,
      content: row.content,
      createdAt: row.createdAt.toISOString(),
    })),
    handoff: extra.handoff ?? isHandoff(asConversationStatus(record.status)),
  };
}
