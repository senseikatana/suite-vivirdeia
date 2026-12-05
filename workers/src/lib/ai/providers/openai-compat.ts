import type { ChatMessage } from "../../types";
import type { ProviderDriver, ProviderConfig } from "../driver";
import { AIProviderError } from "../driver";

/**
 * Driver compatible con el wire format OpenAI `/chat/completions`.
 * Lo comparten OpenAI y Groq (mismo contrato HTTP).
 */
export function createOpenAICompatibleDriver(
  provider: "openai" | "groq" | "radium",
  cfg: ProviderConfig,
): ProviderDriver {
  return {
    provider,
    defaultModel: cfg.defaultModel,
    async complete(messages: ChatMessage[], opts) {
      const model = opts.model ?? cfg.defaultModel;

      const body: Record<string, unknown> = {
        model,
        messages,
        temperature: opts.temperature ?? 0.2,
      };
      if (opts.maxTokens) body.max_tokens = opts.maxTokens;
      if (opts.json) body.response_format = { type: "json_object" };

      const res = await fetch(`${cfg.baseURL}/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: opts.signal,
      });

      if (!res.ok)
        throw new AIProviderError(
          provider,
          res.status,
          await res.text().catch(() => ""),
        );

      const json = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };

      return {
        text: json.choices?.[0]?.message?.content ?? "",
        model,
        usage: json.usage
          ? {
              inputTokens: json.usage.prompt_tokens ?? 0,
              outputTokens: json.usage.completion_tokens ?? 0,
            }
          : undefined,
      };
    },
  };
}
