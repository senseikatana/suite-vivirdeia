import type { ChatMessage, TokenUsage } from "../types";

/** Tipo de mensaje del wire format de chat. */
export type WireMessage = ChatMessage;

/**
 * Driver de bajo nivel: habla con un proveedor concreto y devuelve texto.
 * Normaliza la respuesta al shape `AICompletionText`.
 */
export interface ProviderDriver {
  readonly provider: "openai" | "groq" | "anthropic" | "ollama" | "radium";
  /** Modelo por defecto si no se pasa uno por llamada. */
  readonly defaultModel: string;
  complete(
    messages: ChatMessage[],
    opts: {
      model?: string;
      temperature?: number;
      maxTokens?: number;
      json?: boolean;
      signal?: AbortSignal;
    },
  ): Promise<{ text: string; model: string; usage?: TokenUsage }>;
}

export interface ProviderConfig {
  baseURL: string;
  apiKey: string;
  defaultModel: string;
}

/** Error de transporte con contexto del proveedor (nunca filtra la API key). */
export class AIProviderError extends Error {
  constructor(
    readonly provider: string,
    readonly status: number,
    detail: string,
  ) {
    super(`[${provider}] HTTP ${status}: ${detail.slice(0, 500)}`);
    this.name = "AIProviderError";
  }
}

/** Error cuando el modelo no devuelve JSON válido tras los reintentos. */
export class AIJSONError extends Error {
  constructor(
    message: string,
    readonly raw?: string,
  ) {
    super(message);
    this.name = "AIJSONError";
  }
}
