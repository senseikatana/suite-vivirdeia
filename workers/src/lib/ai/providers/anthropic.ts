import type { ChatMessage, ToolEnv } from "../../types";
import type { ProviderDriver } from "../driver";
import { AIProviderError } from "../driver";

/**
 * Driver para Anthropic (Messages API).
 * - `system` es top-level (no un mensaje del array).
 * - `max_tokens` es obligatorio.
 * - No existe `response_format`: el JSON se fuerza vía prompt.
 */
export function createAnthropicDriver(env: ToolEnv): ProviderDriver {
  if (!env.ANTHROPIC_API_KEY) {
    throw new Error(
      "ANTHROPIC_API_KEY es obligatorio cuando AI_PROVIDER=anthropic",
    );
  }
  const defaultModel = env.ANTHROPIC_MODEL ?? "claude-3-5-haiku-latest";

  return {
    provider: "anthropic",
    defaultModel,
    async complete(messages: ChatMessage[], opts) {
      const model = opts.model ?? defaultModel;
      const system = messages
        .filter((m) => m.role === "system")
        .map((m) => m.content)
        .join("\n\n");
      const turns = messages
        .filter((m) => m.role !== "system")
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": env.ANTHROPIC_API_KEY!,
          "anthropic-version": "2023-06-01",
          // Permite llamar a la API desde el navegador (SPA estática).
          // En servidor es inocua; sin ella el CORS bloquea la petición.
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify({
          model,
          system: system || undefined,
          messages: turns,
          max_tokens: opts.maxTokens ?? 4096,
          temperature: opts.temperature ?? 0.2,
        }),
        signal: opts.signal,
      });

      if (!res.ok)
        throw new AIProviderError(
          "anthropic",
          res.status,
          await res.text().catch(() => ""),
        );

      const json = (await res.json()) as {
        content?: { type: string; text?: string }[];
        usage?: { input_tokens?: number; output_tokens?: number };
      };

      return {
        text: (json.content ?? [])
          .filter((b) => b.type === "text")
          .map((b) => b.text ?? "")
          .join(""),
        model,
        usage: json.usage
          ? {
              inputTokens: json.usage.input_tokens ?? 0,
              outputTokens: json.usage.output_tokens ?? 0,
            }
          : undefined,
      };
    },
  };
}
