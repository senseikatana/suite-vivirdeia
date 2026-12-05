/**
 * Contexto del proyecto en el build estático.
 *
 * No hay disco: los documentos se incrustan en el bundle con `?raw` en tiempo
 * de build. Se recortan con el mismo presupuesto que el servidor SSR.
 */
import agentsRaw from "../../AGENTS.md?raw";
import architectureRaw from "../../ARCHITECTURE.md?raw";
import readmeRaw from "../../README.md?raw";

const PER_FILE = 12_000;
const TOTAL = 24_000;

export interface ProjectFile {
  name: string;
  chars: number;
}

export interface ProjectContext {
  files: ProjectFile[];
  text: string;
}

const SOURCES: { name: string; raw: string }[] = [
  { name: "AGENTS.md", raw: agentsRaw },
  { name: "README.md", raw: readmeRaw },
  { name: "ARCHITECTURE.md", raw: architectureRaw },
];

export function getBrowserProjectContext(): ProjectContext {
  const files: ProjectFile[] = [];
  const blocks: string[] = [];
  let budget = TOTAL;

  for (const source of SOURCES) {
    if (budget <= 0) break;
    if (!source.raw || source.raw.trim().length === 0) continue;

    const limit = Math.min(PER_FILE, budget);
    const content =
      source.raw.length > limit
        ? `${source.raw.slice(0, limit)}\n…(recortado)`
        : source.raw;
    budget -= content.length;

    files.push({ name: source.name, chars: source.raw.length });
    blocks.push(`## ${source.name}\n${content.trim()}`);
  }

  return {
    files,
    text: blocks.join("\n\n").slice(0, TOTAL).trim(),
  };
}
