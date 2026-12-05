import { retrieveKnowledgeFor } from "@/Features/Knowledge";
import type { ServerEnv } from "@/Platform/Env/Env";
import type { AssistantKnowledge } from "../Domain/Ports";

/** Adaptador del puerto `AssistantKnowledge` sobre la feature Knowledge. */
export function createAssistantKnowledge(env: ServerEnv): AssistantKnowledge {
  return {
    retrieve: (ownerId, query, limit, visibility) =>
      retrieveKnowledgeFor(env, ownerId, query, limit, visibility),
  };
}
