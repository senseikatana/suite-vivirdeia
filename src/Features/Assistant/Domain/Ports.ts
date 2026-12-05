import type { RetrievedKnowledge } from "@/Features/Knowledge/Domain/Knowledge";
import type { AssistantMessage } from "./Prompt";
import type { SiteContext } from "./SiteContext";
import type { ProjectContext } from "./Types";

export interface AssistantAi {
  complete(
    messages: AssistantMessage[],
    options?: {
      temperature?: number;
      maxTokens?: number;
      signal?: AbortSignal;
    },
  ): Promise<{ text: string; provider: string; model: string }>;
}

export interface AssistantKnowledge {
  retrieve(
    ownerId: string,
    query: string,
    limit?: number,
    visibility?: "public" | "private" | "all",
  ): Promise<RetrievedKnowledge[]>;
}

export interface AssistantProjectContext {
  load(): Promise<ProjectContext>;
}

export interface AssistantSiteReader {
  read(url: string): Promise<SiteContext>;
}
