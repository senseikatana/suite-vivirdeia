import type {
  RunToolRequest,
  ToolDefinition,
  ToolRunResult,
} from "@shared/types";

const API_URL = import.meta.env.PUBLIC_API_URL;

/** Lanza un error tipado si la respuesta no es la esperada. */
class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    credentials: "include",
    headers: { "content-type": "application/json", ...init?.headers },
    ...init,
  });

  const data = (await res.json().catch(() => null)) as T | null;
  if (!res.ok) {
    throw new ApiError(
      (data as { error?: string } | null)?.error ?? `HTTP ${res.status}`,
      res.status,
    );
  }
  return data as T;
}

/** Obtiene el catálogo completo de herramientas (metadata + preguntas). */
export async function fetchCatalog(): Promise<ToolDefinition[]> {
  const data = await request<{ tools: ToolDefinition[] }>("/api/tools");
  return data.tools;
}

/** Ejecuta una herramienta. Requiere sesión válida (cookie de Better Auth). */
export async function runTool(req: RunToolRequest): Promise<ToolRunResult> {
  return request<ToolRunResult>(
    `/api/tools/${encodeURIComponent(req.slug)}/run`,
    {
      method: "POST",
      body: JSON.stringify({ slug: req.slug, answers: req.answers }),
    },
  );
}
