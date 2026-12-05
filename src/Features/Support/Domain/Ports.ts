import type {
  Channel,
  ConversationMessageRecord,
  ConversationRecord,
  ConversationStatus,
  ConversationSummary,
  MessageRole,
} from "./Conversation";

export interface FindOrCreateConversationInput {
  ownerId: string;
  channel: Channel;
  externalId: string;
  visitorName?: string | null;
  visitorEmail?: string | null;
  visitorPhone?: string | null;
}

export interface VisitorContactPatch {
  name?: string | null;
  email?: string | null;
  phone?: string | null;
}

/**
 * Puerto de persistencia de conversaciones.
 *
 * La implementación real vive en `Adapters/Persistence` (Drizzle + Neon). Los
 * casos de uso solo conocen esta interfaz, así que se prueban con un doble en
 * memoria.
 */
export interface ConversationRepository {
  findOrCreate(
    input: FindOrCreateConversationInput,
  ): Promise<ConversationRecord>;
  get(id: string): Promise<ConversationRecord | null>;
  listMessages(
    conversationId: string,
    limit?: number,
  ): Promise<ConversationMessageRecord[]>;
  addMessage(
    conversationId: string,
    role: MessageRole,
    content: string,
  ): Promise<ConversationMessageRecord>;
  setStatus(
    id: string,
    status: ConversationStatus,
    reason?: string | null,
  ): Promise<void>;
  setVisitorContact(id: string, contact: VisitorContactPatch): Promise<void>;
  list(
    ownerId: string,
    status?: ConversationStatus | "all",
  ): Promise<ConversationSummary[]>;
  recentUserMessageCount(conversationId: string): Promise<number>;
  /** Dueño de los datos: `SUPPORT_OWNER_EMAIL` o la cuenta más antigua. */
  resolveOwner(email?: string): Promise<string | null>;
}

/** Puerto de envío de respuestas del equipo por el canal de la conversación. */
export interface ChannelSender {
  send(externalId: string, text: string): Promise<boolean>;
}
