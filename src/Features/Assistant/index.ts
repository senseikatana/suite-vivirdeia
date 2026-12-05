import type { ServerEnv } from "@/Platform/Env/Env";
import { createAssistantAi } from "./Adapters/AiClient";
import { createAssistantKnowledge } from "./Adapters/KnowledgeAdapter";
import { createProjectContext } from "./Adapters/ProjectContext";
import { createSiteReader } from "./Adapters/SiteReader";
import type { AssistantResult, RunAssistantInput } from "./Domain/Types";
import { runAssistant as runAssistantUseCase } from "./UseCases/RunAssistant";

export { getProjectContext } from "./Adapters/ProjectContext";
export { fetchSiteContext } from "./Adapters/SiteReader";
export { normalizeHttpUrl, siteContextToPrompt } from "./Domain/SiteContext";
export type { SiteContext, SiteHeading, SiteLink } from "./Domain/SiteContext";
export {
  buildAssistantSystemPrompt,
  MAX_MESSAGE_CHARS,
  MAX_MESSAGES,
  sanitizeAssistantMessages,
  URL_RE,
} from "./Domain/Prompt";
export type {
  AssistantMessage,
  AssistantPageContext,
  AssistantPromptOptions,
} from "./Domain/Prompt";
export type {
  AssistantContextInfo,
  AssistantResult,
  ProjectContext,
  ProjectFile,
  RunAssistantInput,
} from "./Domain/Types";

/**
 * Composition root de `Assistant`.
 *
 * El caso de uso recibe puertos; aquí se conectan con el cliente de IA, la
 * feature Knowledge, el contexto del proyecto y el lector de webs.
 */
export function runAssistant(
  env: ServerEnv,
  input: RunAssistantInput,
): Promise<AssistantResult> {
  return runAssistantUseCase(
    {
      ai: createAssistantAi(env),
      knowledge: createAssistantKnowledge(env),
      project: createProjectContext(),
      site: createSiteReader(),
    },
    input,
  );
}
