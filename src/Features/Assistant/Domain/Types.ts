import type { AssistantMessage } from "./Prompt";

export interface ProjectFile {
  name: string;
  chars: number;
}

export interface ProjectContext {
  files: ProjectFile[];
  text: string;
}

export interface AssistantContextInfo {
  project: { used: boolean; files: ProjectFile[] };
  site?: {
    used: boolean;
    url: string;
    title: string;
    ok: boolean;
    chars: number;
    error?: string;
  };
  knowledge?: {
    used: boolean;
    docs: { title: string; score: number }[];
  };
}

export interface AssistantResult {
  reply: string;
  meta: { provider: string; model: string };
  context: AssistantContextInfo;
}

export interface RunAssistantInput {
  /** Usuario autenticado (para recuperar su base de conocimiento). */
  userId?: string;
  messages: AssistantMessage[];
  url?: string;
  useProjectContext?: boolean;
  /** Usa la base de conocimiento del usuario (por defecto, sí). */
  useKnowledge?: boolean;
  /** Página desde la que se abre el asistente. */
  page?: { path?: string; title?: string };
  /** Nombre con el que el usuario quiere que le hable el asistente. */
  userName?: string;
  signal?: AbortSignal;
}
