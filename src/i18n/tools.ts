import type { ToolDefinition } from "@shared/types";
import { getMessages, type Locale } from "./index";

type ToolMeta = { title: string; description: string };

/** Traduce los metadatos visibles de una herramienta y su categoría. */
export function translateTool(
  tool: ToolDefinition,
  locale: Locale,
): ToolDefinition {
  const dictionary = getMessages(locale);
  const meta = (dictionary.tools as Record<string, ToolMeta | undefined>)[
    tool.slug
  ];
  const category =
    (dictionary.categories as Record<string, string | undefined>)[
      tool.category
    ] ?? tool.category;

  if (!meta) return { ...tool, category };
  return {
    ...tool,
    title: meta.title,
    description: meta.description,
    category,
  };
}

export function translateTools(
  tools: ToolDefinition[],
  locale: Locale,
): ToolDefinition[] {
  return tools.map((tool) => translateTool(tool, locale));
}

/** Traduce una categoría suelta (p. ej. la del registry). */
export function translateCategory(category: string, locale: Locale): string {
  const dictionary = getMessages(locale);
  return (
    (dictionary.categories as Record<string, string | undefined>)[category] ??
    category
  );
}
