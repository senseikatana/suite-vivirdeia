/**
 * Registry centralizado de herramientas (Open/Closed).
 *
 * Añadir una herramienta = crear su módulo y llamar a `registerTool(tool)`.
 * Ni las rutas, ni los layouts, ni el Wizard del frontend cambian: el catálogo
 * se sirve dinámicamente desde aquí.
 *
 * El estado es un `Record<string, Tool>` (mapa slug → herramienta). Se registra
 * una sola vez en el arranque del módulo; leer es O(1).
 */
import type { Tool, ToolDefinition } from "@workers/lib/types";

/** Mapa slug → implementación. */
const registry: Record<string, Tool> = Object.create(null) as Record<
  string,
  Tool
>;

/**
 * Registra una herramienta. Un slug duplicado lanza para fallar rápido en
 * desarrollo (dos herramientas no pueden pisarse).
 */
export function registerTool(tool: Tool): void {
  if (!tool.slug)
    throw new Error("registerTool: la herramienta necesita un `slug`");
  if (Object.prototype.hasOwnProperty.call(registry, tool.slug)) {
    throw new Error(`registerTool: el slug "${tool.slug}" ya está registrado`);
  }
  registry[tool.slug] = tool;
}

/** Devuelve la herramienta por slug, o `undefined` si no existe. */
export function getTool(slug: string): Tool | undefined {
  return Object.prototype.hasOwnProperty.call(registry, slug)
    ? registry[slug]
    : undefined;
}

/** Lista todas las herramientas registradas (orden de registro). */
export function listTools(): Tool[] {
  return Object.values(registry);
}

/**
 * Metadata pública del catálogo: omite `run` (y cualquier prompt) para que el
 * frontend reciba solo lo necesario para pintar el Wizard.
 */
export function listToolDefinitions(): ToolDefinition[] {
  return listTools().map((tool) => {
    const { run: _run, ...definition } = tool;
    return definition satisfies ToolDefinition;
  });
}

/** Nº de herramientas registradas (útil para health checks). */
export function toolCount(): number {
  return Object.keys(registry).length;
}
