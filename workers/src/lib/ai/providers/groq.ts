import type { ToolEnv } from "../../types";
import type { ProviderDriver } from "../driver";
import { createOpenAICompatibleDriver } from "./openai-compat";

export function createGroqDriver(env: ToolEnv): ProviderDriver {
  if (!env.GROQ_API_KEY) {
    throw new Error("GROQ_API_KEY es obligatorio cuando AI_PROVIDER=groq");
  }
  return createOpenAICompatibleDriver("groq", {
    baseURL: "https://api.groq.com/openai/v1",
    apiKey: env.GROQ_API_KEY,
    defaultModel: env.GROQ_MODEL ?? "llama-3.3-70b-versatile",
  });
}
