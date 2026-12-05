import type { ToolEnv } from "../../types";
import type { ProviderDriver } from "../driver";
import { createOpenAICompatibleDriver } from "./openai-compat";

export function createOpenAIDriver(env: ToolEnv): ProviderDriver {
  if (!env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY es obligatorio cuando AI_PROVIDER=openai");
  }
  return createOpenAICompatibleDriver("openai", {
    baseURL: "https://api.openai.com/v1",
    apiKey: env.OPENAI_API_KEY,
    defaultModel: env.OPENAI_MODEL ?? "gpt-4o-mini",
  });
}
