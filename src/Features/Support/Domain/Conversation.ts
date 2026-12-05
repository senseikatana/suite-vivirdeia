/**
 * Modelo de una conversación de ayuda pública.
 *
 * Capa `Domain`: sin Astro, Hono, Drizzle, Telegram ni Vue. Solo tipos y
 * reglas que se pueden probar sin infraestructura.
 */

/** Canales de la ayuda pública. */
export type Channel = "web" | "telegram";

/** Estados del escalado a una persona. */
export type ConversationStatus = "bot" | "waiting" | "human" | "closed";

/** Roles de un mensaje dentro de una conversación. */
export type MessageRole = "user" | "assistant" | "human" | "system";

export interface ConversationRecord {
  id: string;
  ownerId: string;
  channel: string;
  externalId: string;
  visitorName: string | null;
  visitorEmail: string | null;
  visitorPhone: string | null;
  status: string;
  handoffReason: string | null;
  lastMessageAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface ConversationMessageRecord {
  id: string;
  conversationId: string;
  role: string;
  content: string;
  createdAt: Date;
}

export interface ConversationSummary extends ConversationRecord {
  preview: string | null;
  messageCount: number;
}

/** Normaliza el estado persistido a un valor conocido. */
export function asConversationStatus(value: string): ConversationStatus {
  return value === "waiting" || value === "human" || value === "closed"
    ? value
    : "bot";
}

/** Hay una persona pendiente o asignada. */
export function isHandoff(status: ConversationStatus): boolean {
  return status !== "bot";
}

/** El bot solo responde mientras la conversación está en modo automático. */
export function canBotReply(status: ConversationStatus): boolean {
  return status === "bot";
}
