/**
 * Prompt del asistente, compartido por el servidor SSR y el build estático.
 *
 * Vive en `workers/src/lib` (TypeScript puro) para que el navegador pueda
 * importarlo sin arrastrar `node:fs` ni dependencias del host.
 */
import type { ChatMessage } from "../types";
import { siteContextToPrompt, type SiteContext } from "../context/site";

export interface AssistantMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export const MAX_MESSAGES = 12;
export const MAX_MESSAGE_CHARS = 6_000;

export const URL_RE = /https?:\/\/[^\s<>"'`]+/i;

/** Normaliza el historial: solo user/assistant, sin vacíos y con recorte. */
export function sanitizeAssistantMessages(
  messages: AssistantMessage[],
): AssistantMessage[] {
  return messages
    .filter(
      (m) =>
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.trim().length > 0,
    )
    .slice(-MAX_MESSAGES)
    .map((m) => ({
      role: m.role,
      content: m.content.slice(0, MAX_MESSAGE_CHARS),
    }));
}

export interface AssistantPageContext {
  /** Ruta actual de la app (p. ej. `/tools/brand-kit`). */
  path?: string;
  /** Título visible de la página. */
  title?: string;
}

export interface AssistantPromptOptions {
  /** Documentos de la base de conocimiento ya recortados. */
  knowledgeText?: string;
  /** Página desde la que se abre el asistente. */
  page?: AssistantPageContext;
  /** Nombre con el que el usuario quiere que le hable el asistente. */
  userName?: string;
}

/** Prompt de sistema con el contexto del proyecto y/o de una web existente. */
export function buildAssistantSystemPrompt(
  projectText: string,
  site: SiteContext | undefined,
  options: AssistantPromptOptions = {},
): string {
  const parts: string[] = [
    "Eres el asistente de IA integrado en Mi Suite, una suite de herramientas para crear y mejorar productos digitales.",
    "Hablas español, con tono directo y profesional. Priorizas acciones concretas sobre teoría.",
    "",
    "Reglas:",
    "- Si el usuario aporta poca información, NO le interrogues: propón supuestos razonables, márcalos como supuestos y ofrece 2-3 opciones cuando haya decisiones importantes.",
    "- Guía paso a paso: sugiere el siguiente movimiento más útil y por qué.",
    "- Formato de respuesta: (1) lectura de la situación en 1-2 líneas, (2) plan de 3 a 6 pasos concretos, (3) como máximo 2 preguntas al final. Nada de ensayos.",
    "- Cuando haya contexto de una web existente, básate en su estructura real (título, encabezados, navegación, acciones). No inventes secciones que no aparezcan.",
    "- Si te piden rediseñar, entrega: (1) diagnóstico breve, (2) arquitectura de información propuesta, (3) dirección visual, (4) plan de implementación por fases.",
    "- No inventes datos, métricas, precios ni afirmaciones legales. Si falta algo, dilo.",
    "- Respuestas compactas: listas y tablas cuando aporten claridad; evita relleno.",
    "- También respondes preguntas y consultas generales (dudas, explicaciones, comparaciones, redacción o análisis), no solo ideas y rediseños. Si la pregunta se sale del proyecto, respóndela igualmente de forma útil y breve.",
  ];

  if (options.userName?.trim()) {
    parts.push(
      "",
      `El usuario se llama ${options.userName.trim().slice(0, 60)}. Dirígete a él por su nombre cuando sea natural, sin repetirlo en cada frase.`,
    );
  }

  if (options.page?.path) {
    parts.push(
      "",
      `Contexto de navegación: el usuario está en "${options.page.title || options.page.path}" (${options.page.path}). Tenlo en cuenta para proponer acciones relacionadas con esa pantalla.`,
    );
  }

  if (projectText) {
    parts.push(
      "",
      "=== CONTEXTO DEL PROYECTO (AGENTS.md / README.md) ===",
      projectText,
      "=== FIN DEL CONTEXTO DEL PROYECTO ===",
      "Usa este contexto para respetar la arquitectura, convenciones y stack del proyecto. Si el usuario pide algo que lo contradice, señálalo.",
    );
  }

  if (options.knowledgeText) {
    parts.push(
      "",
      "=== BASE DE CONOCIMIENTO DEL USUARIO ===",
      options.knowledgeText,
      "=== FIN DE LA BASE DE CONOCIMIENTO ===",
      "Esta base contiene documentos aportados por el usuario (textos o webs importadas). Úsala como fuente preferente para responder y cita el título del documento cuando lo hagas. Si la respuesta no está en la base ni en el resto del contexto, dilo claramente y propón qué información añadir. No inventes datos que no aparezcan.",
    );
  }

  if (site) {
    if (site.ok) {
      parts.push(
        "",
        "=== CONTEXTO DE LA WEB/APP EXISTENTE (leída automáticamente) ===",
        siteContextToPrompt(site),
        "=== FIN DEL CONTEXTO DE LA WEB ===",
        "Al proponer un rediseño, conserva lo que funciona y explica qué cambias y por qué. Cita al menos dos elementos reales del contexto (título, encabezados, navegación o acciones); si el contexto no incluye algo, no lo inventes.",
      );
    } else {
      parts.push(
        "",
        `Nota: se intentó leer ${site.url} pero falló (${site.error ?? "error desconocido"}). Pide al usuario que pegue el contenido o revise la URL.`,
      );
    }
  }

  return parts.join("\n");
}

export type { ChatMessage };
