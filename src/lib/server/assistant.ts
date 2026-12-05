import { createAIClient } from "@workers/lib/ai";
import { fetchSiteContext, type SiteContext } from "@workers/lib/context/site";
import {
  buildAssistantSystemPrompt,
  sanitizeAssistantMessages,
  URL_RE,
  type AssistantMessage,
} from "@workers/lib/assistant/prompt";
import { getProjectContext, type ProjectFile } from "./project-context";
import { knowledgeToPrompt, retrieveKnowledge } from "./knowledge";
import type { ServerEnv } from "./env";

export type { AssistantMessage };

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
  knowledge?: {
    used: boolean;
    docs: { title: string; score: number }[];
  };
}

export interface AssistantResult {
  reply: string;
  meta: { provider: string; model: string };
  context: AssistantContextInfo;
}

export interface RunAssistantInput {
  /** Usuario autenticado (para recuperar su base de conocimiento). */
  userId?: string;
  messages: AssistantMessage[];
  url?: string;
  useProjectContext?: boolean;
  /** Usa la base de conocimiento del usuario (por defecto, sí). */
  useKnowledge?: boolean;
  /** Página desde la que se abre el asistente. */
  page?: { path?: string; title?: string };
  /** Nombre con el que el usuario quiere que le hable el asistente. */
  userName?: string;
  signal?: AbortSignal;
}

/** Ejecuta una conversación del asistente con contexto opcional. */
export async function runAssistant(
  env: ServerEnv,
  input: RunAssistantInput,
): Promise<AssistantResult> {
  const messages = sanitizeAssistantMessages(input.messages);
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

  const knowledge =
    input.userId && input.useKnowledge !== false
      ? await retrieveKnowledge(env, input.userId, lastUser.content)
      : [];

  let site: SiteContext | undefined;
  if (targetUrl) {
    site = await fetchSiteContext(targetUrl);
  }

  const system: AssistantMessage = {
    role: "system",
    content: buildAssistantSystemPrompt(project.text, site, {
      knowledgeText: knowledge.length ? knowledgeToPrompt(knowledge) : "",
      page: input.page,
      userName: input.userName,
    }),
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
      knowledge: {
        used: knowledge.length > 0,
        docs: knowledge.map((doc) => ({
          title: doc.title,
          score: doc.score,
        })),
      },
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
