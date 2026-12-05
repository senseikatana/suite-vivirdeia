import { createAIClient } from "@workers/lib/ai";
import type { ServerEnv } from "@/Platform/Env/Env";
import type { AssistantAi } from "../Domain/Ports";

/** Adaptador del puerto `AssistantAi` sobre el cliente de IA existente. */
export function createAssistantAi(env: ServerEnv): AssistantAi {
  const ai = createAIClient(env);
  return {
    complete: (messages, options) => ai.complete(messages, options),
  };
}
