import type { ServerEnv } from "@/Platform/Env/Env";
import { createAssistantAi } from "./Adapters/AiClient";
import { createAssistantKnowledge } from "./Adapters/KnowledgeAdapter";
import {
  createProjectContext,
  getProjectContext,
} from "./Adapters/ProjectContext";
import { createSiteReader, fetchSiteContext } from "./Adapters/SiteReader";
import {
  normalizeHttpUrl,
  siteContextToPrompt,
  type SiteContext,
} from "./Domain/SiteContext";
import type { AssistantResult, RunAssistantInput } from "./Domain/Types";
import { runAssistant as runAssistantUseCase } from "./UseCases/RunAssistant";

export type { SiteContext, SiteHeading, SiteLink } from "./Domain/SiteContext";
export type {
  AssistantContextInfo,
  AssistantResult,
  ProjectContext,
  ProjectFile,
  RunAssistantInput,
} from "./Domain/Types";
export type {
  AssistantMessage,
  AssistantPageContext,
  AssistantPromptOptions,
} from "./Domain/Prompt";

/**
 * Facade singleton de `Assistant`.
 *
 * Métodos arrow para conservar `this` al desestructurar. Los puertos se
 * construyen por llamada; la facade no guarda estado de request.
 */
export class AssistantFacade {
  static readonly instance = new AssistantFacade();

  private ai = (env: ServerEnv) => createAssistantAi(env);
  private knowledge = (env: ServerEnv) => createAssistantKnowledge(env);
  private project = () => createProjectContext();
  private site = () => createSiteReader();

  run = (env: ServerEnv, input: RunAssistantInput): Promise<AssistantResult> =>
    runAssistantUseCase(
      {
        ai: this.ai(env),
        knowledge: this.knowledge(env),
        project: this.project(),
        site: this.site(),
      },
      input,
    );

  getProjectContext = () => getProjectContext();

  fetchSite = (url: string) => fetchSiteContext(url);

  siteToPrompt = (site: SiteContext) => siteContextToPrompt(site);

  normalizeUrl = (url: string) => normalizeHttpUrl(url);
}

export const assistant = AssistantFacade.instance;
