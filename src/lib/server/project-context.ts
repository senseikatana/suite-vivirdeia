import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";

/**
 * Contexto del proyecto local: lee `AGENTS.md` y `README.md` (y equivalentes)
 * desde el directorio de trabajo para dárselo al asistente.
 *
 * Solo lectura de nombres fijos (nunca rutas del usuario). Cachea 15 s para no
 * golpear el disco en cada mensaje. En runtimes sin `process.cwd()` devuelve
 * vacío y el asistente sigue funcionando sin contexto.
 */

const CANDIDATES = ["AGENTS.md", "README.md", "CLAUDE.md", "CONTRIBUTING.md"];
const PER_FILE = 12_000;
const TOTAL = 24_000;
const TTL_MS = 15_000;

export interface ProjectFile {
  name: string;
  chars: number;
}

export interface ProjectContext {
  files: ProjectFile[];
  text: string;
}

interface CacheEntry extends ProjectContext {
  at: number;
}

let cache: CacheEntry | null = null;

function hasCwd(): boolean {
  return (
    typeof process !== "undefined" &&
    typeof process.cwd === "function" &&
    typeof process.cwd() === "string"
  );
}

/** Devuelve el contexto del proyecto (texto concatenado + lista de archivos). */
export async function getProjectContext(): Promise<ProjectContext> {
  if (!hasCwd()) return { files: [], text: "" };

  const now = Date.now();
  if (cache && now - cache.at < TTL_MS) {
    return { files: cache.files, text: cache.text };
  }

  const root = process.cwd();
  const files: ProjectFile[] = [];
  const blocks: string[] = [];
  let budget = TOTAL;

  for (const name of CANDIDATES) {
    if (budget <= 0) break;
    const path = join(root, name);

    try {
      const info = await stat(path);
      if (!info.isFile() || info.size === 0) continue;

      const raw = await readFile(path, "utf8");
      const limit = Math.min(PER_FILE, budget);
      const content =
        raw.length > limit ? `${raw.slice(0, limit)}\n…(recortado)` : raw;
      budget -= content.length;

      files.push({ name, chars: raw.length });
      blocks.push(`## ${name}\n${content.trim()}`);
    } catch {
      // Archivo inexistente o sin permisos: se omite.
    }
  }

  const text = blocks.join("\n\n").slice(0, TOTAL).trim();

  cache = { files, text, at: now };
  return { files, text };
}
