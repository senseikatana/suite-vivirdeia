/**
 * Asistente IA en el navegador.
 *
 * Misma lógica que `src/lib/server/assistant.ts`, pero obtiene el contexto del
 * proyecto desde el bundle y usa el motor de IA configurado en `localStorage`.
 */
import { createAIClient } from "@workers/lib/ai";
import {
  buildAssistantSystemPrompt,
  sanitizeAssistantMessages,
  URL_RE,
  type AssistantMessage,
} from "@workers/lib/assistant/prompt";
import type { SiteContext } from "@workers/lib/context/site";
import { getAIConfig, aiEnv } from "./ai-config";
import { getBrowserProjectContext, type ProjectFile } from "./browser-context";
import { fetchSiteContextBrowser } from "./browser-site";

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

export async function runAssistantBrowser(
  input: RunAssistantInput,
): Promise<AssistantResult> {
  const messages = sanitizeAssistantMessages(input.messages);
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  if (!lastUser) {
    throw new Error("Falta un mensaje del usuario.");
  }

  const detected = lastUser.content.match(URL_RE)?.[0];
  const targetUrl = (input.url?.trim() || detected || "").trim();

  const project =
    input.useProjectContext === false
      ? { files: [] as ProjectFile[], text: "" }
      : getBrowserProjectContext();

  let site: SiteContext | undefined;
  if (targetUrl) {
    site = await fetchSiteContextBrowser(targetUrl);
  }

  const config = getAIConfig();
  const ai = createAIClient(aiEnv());
  const system: AssistantMessage = {
    role: "system",
    content: buildAssistantSystemPrompt(project.text, site),
  };

  let res;
  try {
    res = await ai.complete([system, ...messages], {
      temperature: 0.5,
      maxTokens: 1000,
      signal: input.signal,
    });
  } catch (err) {
    throw new Error(aiErrorMessage(err, config.provider, config.url), {
      cause: err,
    });
  }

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

/** Mensaje accionable cuando el navegador no puede hablar con el motor de IA. */
export function aiErrorMessage(
  err: unknown,
  provider: string,
  url?: string,
): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/fetch|network|failed|load/i.test(raw)) {
    if (provider === "ollama") {
      return (
        `No se pudo conectar con Ollama en ${url ?? "el endpoint configurado"}. ` +
        "Comprueba que está arrancado y que acepta CORS " +
        '(OLLAMA_ORIGINS="*" ollama serve). Si esta web está en HTTPS, ' +
        "Ollama debe estar detrás de un endpoint HTTPS."
      );
    }
    return `No se pudo conectar con ${provider}. Revisa la API key y que el proveedor permita peticiones desde el navegador (CORS).`;
  }
  return raw;
}
