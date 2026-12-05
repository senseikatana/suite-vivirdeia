/**
 * Contrato compartido (TypeScript puro, sin dependencias de runtime).
 *
 * Este archivo lo importan TANTO el frontend (Astro → Wizard genérico) como el
 * backend (Workers → Registry + run()). No contiene prompts ni lógica de IA:
 * solo las *formas* de los datos que cruzan la frontera HTTP.
 *
 * El backend lo re-exporta y lo extiende en `workers/src/lib/types.ts`
 * (fuente única de verdad: no se duplican definiciones).
 */

/** Proveedores de IA soportados por el cliente modular. */
export type AIProvider = "openai" | "groq" | "anthropic" | "ollama";

/** Mensaje en el formato estándar de chat (compatible con todos los providers). */
export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** Opción de un `select` / `multiselect` del Wizard. */
export interface Option {
  value: string;
  label: string;
}

/** Una pregunta guiada del Wizard. Discriminada por `type`. */
export type Question =
  | {
      type: "text";
      id: string;
      label: string;
      placeholder?: string;
      description?: string;
      required?: boolean;
      minLength?: number;
      maxLength?: number;
    }
  | {
      type: "textarea";
      id: string;
      label: string;
      placeholder?: string;
      description?: string;
      required?: boolean;
      minLength?: number;
      maxLength?: number;
    }
  | {
      type: "select";
      id: string;
      label: string;
      description?: string;
      required?: boolean;
      options: Option[];
    }
  | {
      type: "multiselect";
      id: string;
      label: string;
      description?: string;
      required?: boolean;
      options: Option[];
    }
  | {
      type: "number";
      id: string;
      label: string;
      description?: string;
      required?: boolean;
      min?: number;
      max?: number;
    }
  | {
      type: "boolean";
      id: string;
      label: string;
      description?: string;
      required?: boolean;
    };

/**
 * Metadatos estáticos de una herramienta: TODO lo que necesita el frontend para
 * pintar el Wizard, sin exponer prompts ni lógica del backend.
 */
export interface ToolDefinition {
  /** Identificador único, usado en la URL y en la ruta dinámica. */
  slug: string;
  title: string;
  description: string;
  /** Categoría para agrupar en el catálogo (p. ej. "marketing", "seo", "dev"). */
  category: string;
  /** Emoji o clave de icono que renderiza la UI. */
  icon: string;
  /** Preguntas guiadas que recopila el Wizard antes de ejecutar. */
  questions: Question[];
  /** Forma de la salida de la IA: JSON estructurado o texto plano. */
  output: "json" | "text";
}

/** Respuestas recopiladas por el Wizard, indexadas por `id` de pregunta. */
export type ToolAnswers = Record<string, string | number | boolean | string[]>;

/** Payload que el frontend envía al Worker para ejecutar una herramienta. */
export interface RunToolRequest {
  slug: string;
  answers: ToolAnswers;
}

/** Resultado normalizado que el Worker devuelve al frontend. */
export interface ToolRunResult {
  slug: string;
  ok: boolean;
  /** Resultado estructurado (cuando `output === "json"`). */
  data?: unknown;
  /** Resultado en texto plano (cuando `output === "text"`). */
  text?: string;
  /** Metadatos de transparencia: qué modelo y provider generó el resultado. */
  meta?: {
    provider: AIProvider;
    model: string;
    usage?: { inputTokens: number; outputTokens: number };
  };
  error?: string;
}
