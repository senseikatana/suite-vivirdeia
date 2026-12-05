/**
 * Tipos del núcleo del backend (Workers).
 *
 * Fuente única de verdad: los tipos que cruzan la frontera HTTP viven en
 * `shared/types.ts` y aquí se re-exportan. Este archivo añade SOLO lo que es
 * exclusivo del servidor (Tool con `run()`, ToolContext, ToolResult, contrato
 * del cliente de IA).
 *
 * Nada de aquí se importa desde el frontend: `run()` y los prompts nunca
 * entran al bundle del cliente.
 */
import type {
  AIProvider,
  ChatMessage,
  Option,
  Question,
  RunToolRequest,
  ToolAnswers,
  ToolDefinition,
  ToolRunResult,
} from "../../../shared/types";

// Re-export del contrato para que el backend tenga un único punto de import.
export type {
  AIProvider,
  ChatMessage,
  Option,
  Question,
  RunToolRequest,
  ToolAnswers,
  ToolDefinition,
};

/** Resultado que devuelve `Tool.run()`. Mismo shape que la respuesta HTTP. */
export type ToolResult = ToolRunResult;

// ---------------------------------------------------------------------------
// Entorno del Worker
// ---------------------------------------------------------------------------

/**
 * Variables de entorno que consume el cliente de IA. Todas opcionales: el
 * cliente valida en runtime la que corresponda a `AI_PROVIDER`.
 */
export interface AIEnv {
  AI_PROVIDER?: string;
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
  /** Base URL compatible con OpenAI (OpenAI, TokenHarbor, OpenRouter...). */
  OPENAI_BASE_URL?: string;
  RADIUM_API_KEY?: string;
  RADIUM_MODEL?: string;
  RADIUM_BASE_URL?: string;
  /** Alias aceptado en `.env` (la plantilla usa `RADIUM_URL`). */
  RADIUM_URL?: string;
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_MODEL?: string;
  OLLAMA_URL?: string;
  OLLAMA_MODEL?: string;
}

/**
 * Entorno mínimo que una herramienta puede necesitar. `Bindings` (en
 * `workers/src/types.ts`) lo extiende con las claves obligatorias del Worker.
 */
export interface ToolEnv extends AIEnv {
  DATABASE_URL?: string;
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  APP_ORIGIN?: string;
}

// ---------------------------------------------------------------------------
// Cliente de IA (contrato)
// ---------------------------------------------------------------------------

export interface AIRequestOptions {
  /** Modelo concreto; si se omite usa el default del provider. */
  model?: string;
  temperature?: number;
  maxTokens?: number;
  /** Solicita salida JSON estricta (provider-dependent). */
  json?: boolean;
  signal?: AbortSignal;
}

export interface JsonRequestOptions extends AIRequestOptions {
  /** Descripción de la forma esperada, inyectada en el prompt de refuerzo. */
  expectedShape?: string;
  /** Reintentos correctivos tras un JSON inválido (default 1). */
  maxRetries?: number;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface AICompletion {
  text: string;
  provider: AIProvider;
  model: string;
  usage?: TokenUsage;
}

/**
 * Capacidad de IA que recibe cada herramienta. Es una interfaz (no la clase
 * concreta) para que `Tool` no dependa del transporte HTTP y se pueda mockear
 * en tests.
 */
export interface AICapability {
  readonly provider: AIProvider;
  /** Modelo por defecto del provider (metadatos de transparencia). */
  readonly model: string;
  complete(
    messages: ChatMessage[],
    options?: AIRequestOptions,
  ): Promise<AICompletion>;
  completeJson<T = unknown>(
    messages: ChatMessage[],
    options?: JsonRequestOptions,
  ): Promise<T>;
}

// ---------------------------------------------------------------------------
// Herramientas
// ---------------------------------------------------------------------------

/** Contexto de ejecución: todo lo que `run()` necesita, ya resuelto y seguro. */
export interface ToolContext {
  /** Entorno del Worker (nunca se serializa al cliente). */
  env: ToolEnv;
  /** Id del usuario autenticado (verificado por el guard de sesión). */
  userId: string;
  /** Cliente de IA ya instanciado según `AI_PROVIDER`. */
  ai: AICapability;
  /** Respuestas validadas del Wizard. */
  answers: ToolAnswers;
  /**
   * Contexto opcional del proyecto (AGENTS.md/README.md) inyectado por el host.
   * El Worker no lo lee del disco; el runtime SSR sí. Opcional para portabilidad.
   */
  projectContext?: string;
  /** Señal de cancelación del request. */
  signal?: AbortSignal;
}

/**
 * Una herramienta = metadata (para el Wizard) + `run()` (prompt propio + IA).
 * Open/Closed: añadir una herramienta no obliga a tocar rutas ni layouts.
 */
export interface Tool extends ToolDefinition {
  run(ctx: ToolContext): Promise<ToolResult>;
}
