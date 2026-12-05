import type { ToolEnv } from "../../types";
import type { ProviderDriver } from "../driver";
import { createOpenAICompatibleDriver } from "./openai-compat";

export function createOpenAIDriver(env: ToolEnv): ProviderDriver {
  if (!env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY es obligatorio cuando AI_PROVIDER=openai");
  }
  // Compatible con cualquier gateway OpenAI: OpenAI, TokenHarbor, OpenRouter…
  const baseURL = (env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(
    /\/$/,
    "",
  );
  return createOpenAICompatibleDriver("openai", {
    baseURL,
    apiKey: env.OPENAI_API_KEY,
    defaultModel: env.OPENAI_MODEL ?? "gpt-4o-mini",
  });
}
