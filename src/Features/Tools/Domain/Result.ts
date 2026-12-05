import type { ToolContext, ToolResult } from "@workers/lib/types";

/**
 * Metadatos de transparencia para cualquier resultado generado por IA.
 * Centralizado para que todas las herramientas reporten provider/model igual.
 */
export function toolMeta(ctx: ToolContext): NonNullable<ToolResult["meta"]> {
  return { provider: ctx.ai.provider, model: ctx.ai.model };
}
