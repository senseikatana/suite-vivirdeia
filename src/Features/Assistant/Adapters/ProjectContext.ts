import type { AssistantProjectContext } from "../Domain/Ports";
import type { ProjectContext, ProjectFile } from "../Domain/Types";

/**
 * Contexto del proyecto para el asistente.
 *
 * Los documentos se incrustan **en tiempo de build** con `import.meta.glob`,
 * así el mismo código funciona en Node (localhost) y en Cloudflare Workers,
 * donde no hay sistema de ficheros. Al editar un documento, Vite recarga el
 * módulo y el contenido se actualiza en desarrollo.
 *
 * Solo se leen nombres fijos (nunca rutas del usuario).
 */

const CANDIDATES = ["AGENTS.md", "README.md", "CLAUDE.md", "CONTRIBUTING.md"];
const PER_FILE = 12_000;
const TOTAL = 24_000;

const SOURCES = import.meta.glob("/{AGENTS,README,CLAUDE,CONTRIBUTING}.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

/** Adaptador del puerto `AssistantProjectContext`. */
export function createProjectContext(): AssistantProjectContext {
  return { load: getProjectContext };
}

let cached: ProjectContext | null = null;

/** Devuelve el contexto del proyecto (texto concatenado + lista de archivos). */
export async function getProjectContext(): Promise<ProjectContext> {
  if (cached) return cached;

  const files: ProjectFile[] = [];
  const blocks: string[] = [];
  let budget = TOTAL;

  for (const name of CANDIDATES) {
    if (budget <= 0) break;

    const raw = SOURCES[`/${name}`];
    if (typeof raw !== "string" || raw.length === 0) continue;

    const limit = Math.min(PER_FILE, budget);
    const content =
      raw.length > limit ? `${raw.slice(0, limit)}\n…(recortado)` : raw;
    budget -= content.length;

    files.push({ name, chars: raw.length });
    blocks.push(`## ${name}\n${content.trim()}`);
  }

  cached = { files, text: blocks.join("\n\n").slice(0, TOTAL).trim() };
  return cached;
}
