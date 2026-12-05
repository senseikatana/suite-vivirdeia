import type { Locale } from "@/i18n";

/** Mensaje que el asistente público recibe como historial. */
export interface SupportMessage {
  role: "user" | "assistant" | "human";
  content: string;
}

export interface SupportReply {
  reply: string;
  docs: { title: string; score: number }[];
  /** El modelo no encontró respuesta en la base de conocimiento. */
  uncertain: boolean;
}

export interface SupportAssistantInput {
  ownerId: string;
  messages: SupportMessage[];
  locale?: Locale;
  brand?: string;
}

/**
 * Puerto de salida hacia el asistente de soporte.
 *
 * El caso de uso no sabe si detrás hay Radium, OpenAI u otro proveedor.
 */
export interface SupportAssistant {
  reply(input: SupportAssistantInput): Promise<SupportReply>;
}
