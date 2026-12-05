import { createAIClient } from "@workers/lib/ai";
import {
  fetchSiteContext,
  siteContextToPrompt,
  type SiteContext,
} from "@workers/lib/context/site";
import { getProjectContext, type ProjectFile } from "./project-context";
import type { ServerEnv } from "./env";

export interface AssistantMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AssistantContextInfo {
  project: { used: boolean; files: ProjectFile[] };
  site?: {
    used: boolean;
    url: string;
    title: string;
    ok: boolean;
    chars: number;
    error?: string;
  };
}

export interface AssistantResult {
  reply: string;
  meta: { provider: string; model: string };
  context: AssistantContextInfo;
}

const MAX_MESSAGES = 12;
const MAX_MESSAGE_CHARS = 6_000;

const URL_RE = /https?:\/\/[^\s<>"'`]+/i;

function sanitize(messages: AssistantMessage[]): AssistantMessage[] {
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

function buildSystemPrompt(
  projectText: string,
  site: SiteContext | undefined,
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
  ];

  if (projectText) {
    parts.push(
      "",
      "=== CONTEXTO DEL PROYECTO (AGENTS.md / README.md) ===",
      projectText,
      "=== FIN DEL CONTEXTO DEL PROYECTO ===",
      "Usa este contexto para respetar la arquitectura, convenciones y stack del proyecto. Si el usuario pide algo que lo contradice, señálalo.",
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

export interface RunAssistantInput {
  messages: AssistantMessage[];
  url?: string;
  useProjectContext?: boolean;
  signal?: AbortSignal;
}

/** Ejecuta una conversación del asistente con contexto opcional. */
export async function runAssistant(
  env: ServerEnv,
  input: RunAssistantInput,
): Promise<AssistantResult> {
  const messages = sanitize(input.messages);
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  if (!lastUser) {
    throw new Error("Falta un mensaje del usuario.");
  }

  // URL explícita o detectada en el último mensaje del usuario.
  const detected = lastUser.content.match(URL_RE)?.[0];
  const targetUrl = (input.url?.trim() || detected || "").trim();

  const project =
    input.useProjectContext === false
      ? { files: [], text: "" }
      : await getProjectContext();

  let site: SiteContext | undefined;
  if (targetUrl) {
    site = await fetchSiteContext(targetUrl);
  }

  const system: AssistantMessage = {
    role: "system",
    content: buildSystemPrompt(project.text, site),
  };

  // El historial del usuario/assistente va después del system.
  const ai = createAIClient(env);
  const res = await ai.complete([system, ...messages], {
    temperature: 0.5,
    maxTokens: 1000,
    signal: input.signal,
  });

  return {
    reply: res.text.trim(),
    meta: { provider: res.provider, model: res.model },
    context: {
      project: { used: project.files.length > 0, files: project.files },
      ...(site
        ? {
            site: {
              used: site.ok,
              url: site.url,
              title: site.title ?? site.url,
              ok: site.ok,
              chars: site.text.length,
              ...(site.error ? { error: site.error } : {}),
            },
          }
        : {}),
    },
  };
}
