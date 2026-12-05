import type { ConversationStatus } from "./conversations";

/**
 * Estado durable de una instancia `TelegramAgent` (una por `chat_id`).
 *
 * Guardamos aquí solo metadatos del chat y del cursor de updates. El
 * historial conversacional sigue viviendo en Neon (`conversation` /
 * `conversation_message`), que es la fuente de verdad compartida con
 * `/support` y `/team`. Duplicar los mensajes en el Durable Object crearía
 * dos verdades que se desincronizan en cuanto una persona del equipo responde
 * desde la bandeja.
 *
 * Las fechas se guardan como epoch en milisegundos porque el estado del
 * Agent se serializa a JSON y `Date` no sobrevive al viaje.
 */
export interface TelegramAgentState {
  /** `chat_id` de Telegram (también forma parte del nombre de la instancia). */
  chatId: string;
  /** Cuenta que atiende la conversación; se resuelve en el webhook. */
  ownerId: string | null;
  /** Updates aceptados (mensajes nuevos, no reintentos de Telegram). */
  acceptedMessages: number;
  /** Updates descartados por deduplicación durable. */
  duplicates: number;
  /** Último `update_id` visto (aceptado o duplicado). */
  lastUpdateId: string | null;
  /** Fecha del último mensaje aceptado. */
  lastMessageAt: number | null;
  /** Extracto corto del último mensaje, útil para diagnóstico y bandeja. */
  lastMessagePreview: string | null;
  /** Fecha en la que el asistente generó la última respuesta. */
  lastReplyAt: number | null;
  /** Conversación de Neon asociada a este chat. */
  conversationId: string | null;
  /** Estado de handoff espejo del de Neon. */
  status: ConversationStatus | "unknown";
  /** Hay una persona pendiente/asignada. */
  pendingHandoff: boolean;
  /** Último error de procesamiento (se limpia al completar un turno). */
  lastError: string | null;
}

/** Longitud máxima del extracto que se persiste en el estado. */
export const PREVIEW_CHARS = 160;

export function createTelegramAgentState(chatId = ""): TelegramAgentState {
  return {
    chatId,
    ownerId: null,
    acceptedMessages: 0,
    duplicates: 0,
    lastUpdateId: null,
    lastMessageAt: null,
    lastMessagePreview: null,
    lastReplyAt: null,
    conversationId: null,
    status: "unknown",
    pendingHandoff: false,
    lastError: null,
  };
}

/** Normaliza el texto y lo recorta para el estado (nunca lanza). */
export function previewText(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= PREVIEW_CHARS) return clean;
  return `${clean.slice(0, PREVIEW_CHARS - 1)}…`;
}

/** Transición pura al aceptar un mensaje nuevo. */
export function applyIncomingMessage(
  state: TelegramAgentState,
  message: { chatId: string; id: string; text: string },
  ownerId: string,
  now = Date.now(),
): TelegramAgentState {
  return {
    ...state,
    chatId: message.chatId,
    ownerId,
    acceptedMessages: state.acceptedMessages + 1,
    lastUpdateId: message.id,
    lastMessageAt: now,
    lastMessagePreview: previewText(message.text),
    lastError: null,
  };
}

/** Transición pura cuando Telegram reintenta un update ya aceptado. */
export function applyDuplicateUpdate(
  state: TelegramAgentState,
  updateId: string,
): TelegramAgentState {
  return {
    ...state,
    duplicates: state.duplicates + 1,
    lastUpdateId: updateId,
    // No tocamos `lastMessageAt`: el mensaje original ya quedó registrado.
    lastError: null,
  };
}

/** Resultado de un turno ya resuelto (lo devuelve `handleTelegramMessage`). */
export interface TelegramTurnOutcome {
  conversationId: string;
  status: ConversationStatus;
  handoff: boolean;
  reply: string | null;
}

/** Mensaje mínimo necesario para decidir cómo reanudar un turno. */
export interface RetryMessage {
  role: string;
  content: string;
  createdAt: Date;
}

/** Plan de un reintento de la cola. */
export type TelegramRetryPlan =
  | { action: "process" }
  | { action: "resume" }
  | { action: "complete"; reply: string };

/**
 * Decide si un intento debe procesar, reanudar o solo reenviar.
 *
 * - `complete`: el turno anterior ya generó respuesta para ESTE mensaje; solo
 *   hay que reenviarla (por ejemplo, falló el envío a Telegram).
 * - `resume`: el mensaje del usuario ya está persistido pero falta la
 *   respuesta; se genera sin volver a insertarlo.
 * - `process`: no hay rastro de este mensaje; se procesa desde cero.
 *
 * La comparación por contenido evita confundir una respuesta antigua con la
 * del turno actual cuando el intento anterior falló antes de guardar nada.
 */
export function planTelegramRetry(
  messages: RetryMessage[],
  content: string,
  attempt: number,
): TelegramRetryPlan {
  if (attempt <= 1) return { action: "process" };

  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  if (!lastUser || lastUser.content !== content) return { action: "process" };

  const lastAssistant = [...messages]
    .reverse()
    .find((m) => m.role === "assistant");

  if (lastAssistant && lastAssistant.createdAt > lastUser.createdAt) {
    return { action: "complete", reply: lastAssistant.content };
  }

  return { action: "resume" };
}

/** Transición pura cuando termina (o se reanuda) el turno del asistente. */
export function applyTurnResult(
  state: TelegramAgentState,
  result: TelegramTurnOutcome,
  now = Date.now(),
): TelegramAgentState {
  return {
    ...state,
    conversationId: result.conversationId,
    status: result.status,
    pendingHandoff: result.handoff,
    lastReplyAt: result.reply ? now : state.lastReplyAt,
    lastError: null,
  };
}

/** Transición pura al fallar un intento (el ítem de la cola se reintenta). */
export function applyTurnError(
  state: TelegramAgentState,
  error: unknown,
): TelegramAgentState {
  const message = error instanceof Error ? error.message : String(error);
  return {
    ...state,
    lastError: message.slice(0, 500),
  };
}
