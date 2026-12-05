/**
 * Ejecución de herramientas en el navegador.
 *
 * Importa el registry real del proyecto (`workers/src/lib/tools`) y ejecuta
 * `tool.run()` con un `AICapability` construido desde la config local. Por eso
 * las herramientas, prompts y validaciones son exactamente los mismos que en
 * el servidor.
 */
import "@workers/lib/tools/definitions";
import { getTool } from "@workers/lib/tools/registry";
import { listToolDefinitions } from "@workers/lib/tools/registry";
import { createAIClient } from "@workers/lib/ai";
import type { ToolAnswers, ToolDefinition, ToolRunResult } from "@shared/types";
import { aiEnv, getAIConfig } from "./ai-config";
import { aiErrorMessage } from "./browser-assistant";
import { getBrowserProjectContext } from "./browser-context";
import { logActivity, saveToolProject } from "./local-data";
import { requireUser } from "./local-auth";

function isEmpty(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    value === "" ||
    (Array.isArray(value) && value.length === 0)
  );
}

/** Catálogo serializable (sin `run`) para el sidebar, catálogo y wizard. */
export function listDefinitions(): ToolDefinition[] {
  return listToolDefinitions();
}

export function getToolDefinition(slug: string): ToolDefinition | null {
  const tool = getTool(slug);
  if (!tool) return null;
  const { run: _run, ...definition } = tool;
  return definition;
}

export interface LocalToolResult extends ToolRunResult {
  projectId?: string;
}

/** Ejecuta una herramienta, registra actividad y guarda el proyecto. */
export async function runToolLocal(
  slug: string,
  answers: ToolAnswers,
): Promise<LocalToolResult> {
  const tool = getTool(slug);
  if (!tool) throw new Error(`Herramienta desconocida: ${slug}`);

  const user = requireUser();

  const missing = tool.questions.filter(
    (question) => question.required && isEmpty(answers[question.id]),
  );
  if (missing.length > 0) {
    throw new Error(
      `Faltan campos requeridos: ${missing
        .map((question) => question.id)
        .join(", ")}`,
    );
  }

  const config = getAIConfig();
  const ai = createAIClient(aiEnv());
  const project = getBrowserProjectContext();

  let result: ToolRunResult;
  try {
    result = await tool.run({
      env: aiEnv(),
      userId: user.id,
      ai,
      answers,
      projectContext: project.text || undefined,
    });
  } catch (err) {
    throw new Error(aiErrorMessage(err, config.provider, config.url), {
      cause: err,
    });
  }

  logActivity(user.id, tool, result);
  const saved = saveToolProject(user.id, { tool, answers, result });
  return saved ? { ...result, projectId: saved.id } : result;
}
