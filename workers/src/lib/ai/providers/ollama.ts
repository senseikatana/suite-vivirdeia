import type { ChatMessage, ToolEnv } from "../../types";
import type { ProviderDriver } from "../driver";
import { AIProviderError } from "../driver";

/**
 * Driver para Ollama local (`/api/chat`).
 * - Sin API key.
 * - `format: "json"` fuerza salida JSON en modelos que lo soportan.
 */
export function createOllamaDriver(env: ToolEnv): ProviderDriver {
  const baseURL = (env.OLLAMA_URL ?? "http://localhost:11434").replace(
    /\/$/,
    "",
  );
  const defaultModel = env.OLLAMA_MODEL ?? "llama3.2";

  return {
    provider: "ollama",
    defaultModel,
    async complete(messages: ChatMessage[], opts) {
      const model = opts.model ?? defaultModel;

      const body: Record<string, unknown> = {
        model,
        messages,
        stream: false,
        options: {
          temperature: opts.temperature ?? 0.2,
          ...(opts.maxTokens ? { num_predict: opts.maxTokens } : {}),
        },
      };
      if (opts.json) body.format = "json";

      const res = await fetch(`${baseURL}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: opts.signal,
      });

      if (!res.ok)
        throw new AIProviderError(
          "ollama",
          res.status,
          await res.text().catch(() => ""),
        );

      const json = (await res.json()) as {
        message?: { content?: string };
        prompt_eval_count?: number;
        eval_count?: number;
      };

      return {
        text: json.message?.content ?? "",
        model,
        usage: {
          inputTokens: json.prompt_eval_count ?? 0,
          outputTokens: json.eval_count ?? 0,
        },
      };
    },
  };
}
