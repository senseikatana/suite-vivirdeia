// Efecto secundario: registra todas las herramientas en el Registry.
import "./Definitions";

import {
  getTool,
  listToolDefinitions,
  listTools,
  toolCount,
} from "./Domain/Registry";

export type {
  Tool,
  ToolContext,
  ToolDefinition,
  ToolResult,
} from "@workers/lib/types";

/**
 * Facade singleton del registry de herramientas.
 *
 * El registro se llena al importar `./Definitions`; la facade expone una API
 * estable y arrow functions para poder desestructurarla sin perder `this`.
 */
export class ToolsFacade {
  static readonly instance = new ToolsFacade();

  get = (slug: string) => getTool(slug);

  list = () => listTools();

  definitions = () => listToolDefinitions();

  count = () => toolCount();
}

export const tools = ToolsFacade.instance;
