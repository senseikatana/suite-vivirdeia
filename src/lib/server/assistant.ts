import { createAIClient } from "@workers/lib/ai";
import { fetchSiteContext, type SiteContext } from "@workers/lib/context/site";
import {
  buildAssistantSystemPrompt,
  sanitizeAssistantMessages,
  URL_RE,
  type AssistantMessage,
} from "@workers/lib/assistant/prompt";
import { getProjectContext, type ProjectFile } from "./project-context";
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
}

export interface AssistantResult {
  reply: string;
  meta: { provider: string; model: string };
  context: AssistantContextInfo;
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

  let site: SiteContext | undefined;
  if (targetUrl) {
    site = await fetchSiteContext(targetUrl);
  }

  const system: AssistantMessage = {
    role: "system",
    content: buildAssistantSystemPrompt(project.text, site),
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
