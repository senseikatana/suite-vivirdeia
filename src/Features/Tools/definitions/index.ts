/**
 * Bootstrap del catálogo de herramientas.
 *
 * Importar este módulo (una sola vez) registra todas las herramientas en el
 * Registry. Ni las rutas ni el frontend conocen los slugs: el catálogo se sirve
 * dinámicamente desde `listToolDefinitions()`.
 *
 * Añadir una herramienta = crear su módulo en `definitions/` y añadirlo aquí.
 * Open/Closed: no se tocan rutas, layouts ni el Wizard.
 */
import { getTool, registerTool } from "../Domain/Registry";
import { tool as adsSpy } from "./ads-spy";
import { tool as brandKit } from "./brand-kit";
import { tool as landingAnalyzer } from "./landing-analyzer";
import { tool as names } from "./names";
import { tool as pricer } from "./pricer";
import { tool as presupuestos } from "./presupuestos";
import { tool as prospector } from "./prospector";
import { tool as rentabilidad } from "./rentabilidad";
import { tool as roadmapScoper } from "./roadmap-scoper";
import { tool as securityCheck } from "./security-check";

/** Herramientas disponibles (orden de aparición en el catálogo). */
export const toolModules = [
  roadmapScoper,
  securityCheck,
  prospector,
  adsSpy,
  rentabilidad,
  presupuestos,
  brandKit,
  names,
  landingAnalyzer,
  pricer,
] as const;

// Registro idempotente: en dev el HMR re-evalúa este módulo, así que solo
// registramos slugs nuevos. Un slug duplicado DENTRO del catálogo sí falla.
const seen = new Set<string>();
for (const tool of toolModules) {
  if (seen.has(tool.slug)) {
    throw new Error(`slug duplicado en el catálogo: ${tool.slug}`);
  }
  seen.add(tool.slug);
  if (!getTool(tool.slug)) registerTool(tool);
}
