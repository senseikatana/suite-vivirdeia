import { knowledgeToPrompt } from "@/Features/Knowledge/Domain/Text";
import {
  buildAssistantSystemPrompt,
  sanitizeAssistantMessages,
  URL_RE,
} from "../Domain/Prompt";
import type {
  AssistantAi,
  AssistantKnowledge,
  AssistantProjectContext,
  AssistantSiteReader,
} from "../Domain/Ports";
import type { AssistantMessage } from "../Domain/Prompt";
import type { SiteContext } from "../Domain/SiteContext";
import type { AssistantResult, RunAssistantInput } from "../Domain/Types";

export interface RunAssistantDeps {
  ai: AssistantAi;
  knowledge: AssistantKnowledge;
  project: AssistantProjectContext;
  site: AssistantSiteReader;
}

/**
 * Ejecuta una conversación del asistente con contexto opcional.
 *
 * Los puertos (`ai`, `knowledge`, `project`, `site`) se inyectan desde el
 * composition root; en tests se sustituyen por dobles sin red ni disco.
 */
export async function runAssistant(
  deps: RunAssistantDeps,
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
      : await deps.project.load();

  const knowledge =
    input.userId && input.useKnowledge !== false
      ? await deps.knowledge.retrieve(input.userId, lastUser.content)
      : [];

  let site: SiteContext | undefined;
  if (targetUrl) {
    site = await deps.site.read(targetUrl);
  }

  const system: AssistantMessage = {
    role: "system",
    content: buildAssistantSystemPrompt(project.text, site, {
      knowledgeText: knowledge.length ? knowledgeToPrompt(knowledge) : "",
      page: input.page,
      userName: input.userName,
    }),
  };

  const res = await deps.ai.complete([system, ...messages], {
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
