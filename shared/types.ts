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
export type AIProvider = "openai" | "groq" | "anthropic" | "ollama" | "radium";

/** Mensaje en el formato estándar de chat (compatible con todos los providers). */
export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** Opción de un `single` / `multi` del Wizard. */
export interface Option {
  value: string;
  label: string;
  /** Microcopy de ayuda bajo la opción (opcional). */
  hint?: string;
}

/**
 * Una pregunta guiada del Wizard. Discriminada por `type`.
 *
 * - `text`     → una línea
 * - `textarea` → varias líneas
 * - `single`   → elegir UNA opción
 * - `multi`    → elegir VARIAS opciones
 * - `number`   → valor numérico
 * - `boolean`  → sí/no
 */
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
      type: "single";
      id: string;
      label: string;
      description?: string;
      required?: boolean;
      options: Option[];
    }
  | {
      type: "multi";
      id: string;
      label: string;
      description?: string;
      required?: boolean;
      options: Option[];
      /** Máximo de opciones seleccionables (opcional). */
      maxItems?: number;
    }
  | {
      type: "number";
      id: string;
      label: string;
      description?: string;
      required?: boolean;
      min?: number;
      max?: number;
      step?: number;
      /** Unidad mostrada junto al campo (p. ej. "€", "%", "días"). */
      unit?: string;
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
  /** Categoría para agrupar en el catálogo (p. ej. "estrategia", "seguridad"). */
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
  /** Resultado estructurado (herramientas analíticas / generativas). */
  data?: unknown;
  /** Prompt listo para copiar (herramientas de generación de prompts). */
  prompt?: string;
  /** Puntuación 0–100 (herramientas de scoring). */
  score?: number;
  /** Resultado en texto plano (cuando `output === "text"`). */
  text?: string;
  /** Versión Markdown generada por el asistente a partir del resultado. */
  markdown?: string;
  /** Metadatos de transparencia: qué modelo y provider generó el resultado. */
  meta?: {
    provider: AIProvider;
    model: string;
    usage?: { inputTokens: number; outputTokens: number };
  };
  /** Id del proyecto guardado automáticamente (si se pudo persistir). */
  projectId?: string;
  error?: string;
}
