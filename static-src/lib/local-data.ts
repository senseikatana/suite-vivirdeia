/**
 * Datos locales del build estático: proyectos, CRM y actividad.
 *
 * Las formas imitan las respuestas del backend SSR para que los componentes
 * existentes (`ProjectsBrowser`, `DataTable`, `Wizard`…) funcionen sin cambios.
 */
import type { ToolAnswers, ToolRunResult } from "@shared/types";
import { nowIso, readJson, uid, userKey, writeJson } from "./storage";

// ---------------------------------------------------------------------------
// Proyectos
// ---------------------------------------------------------------------------

export interface ProjectItem {
  id: string;
  toolSlug: string;
  toolTitle: string;
  title: string;
  kind: string;
  prompt: string | null;
  resultJson: unknown;
  score: number | null;
  answers: unknown;
  createdAt: string;
  updatedAt: string;
}

function projectsKey(userId: string): string {
  return userKey(userId, "projects");
}

function loadProjects(userId: string): ProjectItem[] {
  return readJson<ProjectItem[]>(projectsKey(userId), []);
}

function saveProjects(userId: string, items: ProjectItem[]): void {
  writeJson(projectsKey(userId), items);
}

function asText(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.filter(Boolean).join(", ");
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return "";
}

const TITLE_KEYS = [
  "idea",
  "descripcion",
  "producto",
  "nombre",
  "cliente",
  "objetivo",
  "problema",
  "brief",
];

/** Título legible a partir de las respuestas (misma heurística que el SSR). */
export function buildProjectTitle(
  answers: ToolAnswers,
  fallback: string,
): string {
  const candidates = [
    ...TITLE_KEYS.map((key) => answers[key]),
    ...Object.values(answers),
  ];
  for (const candidate of candidates) {
    const text = asText(candidate).replace(/\s+/g, " ").trim();
    if (text.length >= 3) {
      return text.length > 100 ? `${text.slice(0, 97)}…` : text;
    }
  }
  return fallback;
}

export function listProjects(
  userId: string,
  options: { toolSlug?: string; limit?: number; offset?: number } = {},
): ProjectItem[] {
  const { toolSlug, limit = 50, offset = 0 } = options;
  return loadProjects(userId)
    .filter((item) => (toolSlug ? item.toolSlug === toolSlug : true))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(offset, offset + limit);
}

export function projectCount(userId: string): number {
  return loadProjects(userId).length;
}

export function getProject(userId: string, id: string): ProjectItem | null {
  return loadProjects(userId).find((item) => item.id === id) ?? null;
}

export interface SaveProjectInput {
  tool: { slug: string; title: string };
  answers: ToolAnswers;
  result: ToolRunResult;
}

/** Guarda una ejecución como proyecto reutilizable. */
export function saveToolProject(
  userId: string,
  { tool, answers, result }: SaveProjectInput,
): ProjectItem | null {
  const hasPrompt =
    typeof result.prompt === "string" && result.prompt.trim().length > 0;
  const hasData = result.data !== undefined;
  const hasText =
    typeof result.text === "string" && result.text.trim().length > 0;

  if (!hasPrompt && !hasData && !hasText && typeof result.score !== "number") {
    return null;
  }

  const kind = hasPrompt
    ? "prompt"
    : hasData
      ? "json"
      : hasText
        ? "text"
        : "score";

  const at = nowIso();
  const item: ProjectItem = {
    id: uid(),
    toolSlug: tool.slug,
    toolTitle: tool.title,
    title: buildProjectTitle(answers, tool.title),
    kind,
    prompt: hasPrompt ? result.prompt!.trim() : null,
    resultJson: hasData ? result.data : null,
    score: typeof result.score === "number" ? result.score : null,
    answers,
    createdAt: at,
    updatedAt: at,
  };

  saveProjects(userId, [item, ...loadProjects(userId)]);
  return item;
}

export interface CreateProjectInput {
  toolSlug: string;
  toolTitle: string;
  title: string;
  kind?: string;
  prompt?: string | null;
  resultJson?: unknown;
  score?: number | null;
  answers?: unknown;
}

export function createProject(
  userId: string,
  input: CreateProjectInput,
): ProjectItem | null {
  const title = input.title.replace(/\s+/g, " ").trim().slice(0, 120);
  if (!title) return null;

  const at = nowIso();
  const item: ProjectItem = {
    id: uid(),
    toolSlug: input.toolSlug,
    toolTitle: input.toolTitle,
    title,
    kind: input.kind ?? "text",
    prompt: input.prompt?.trim() || null,
    resultJson: input.resultJson ?? null,
    score: typeof input.score === "number" ? input.score : null,
    answers: input.answers ?? null,
    createdAt: at,
    updatedAt: at,
  };

  saveProjects(userId, [item, ...loadProjects(userId)]);
  return item;
}

export function renameProject(
  userId: string,
  id: string,
  title: string,
): ProjectItem | null {
  const clean = title.replace(/\s+/g, " ").trim().slice(0, 120);
  if (!clean) return null;

  let updated: ProjectItem | null = null;
  const items = loadProjects(userId).map((item) => {
    if (item.id !== id) return item;
    updated = { ...item, title: clean, updatedAt: nowIso() };
    return updated;
  });
  if (updated) saveProjects(userId, items);
  return updated;
}

export function deleteProject(userId: string, id: string): boolean {
  const items = loadProjects(userId);
  const next = items.filter((item) => item.id !== id);
  if (next.length === items.length) return false;
  saveProjects(userId, next);
  return true;
}

// ---------------------------------------------------------------------------
// CRM
// ---------------------------------------------------------------------------

export type CrmTable = "clients" | "contacts" | "campaigns";

export const CRM_TABLES: readonly CrmTable[] = [
  "clients",
  "contacts",
  "campaigns",
];

export function isCrmTable(value: string): value is CrmTable {
  return (CRM_TABLES as readonly string[]).includes(value);
}

export interface CrmRow extends Record<string, unknown> {
  id: string;
  createdAt: string;
  updatedAt: string;
}

function crmKey(userId: string, table: CrmTable): string {
  return userKey(userId, `crm:${table}`);
}

function loadCrm(userId: string, table: CrmTable): CrmRow[] {
  return readJson<CrmRow[]>(crmKey(userId, table), []);
}

function saveCrm(userId: string, table: CrmTable, rows: CrmRow[]): void {
  writeJson(crmKey(userId, table), rows);
}

function text(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const clean = String(value).trim();
  return clean.length > 0 ? clean : null;
}

function opt(value: unknown): string | undefined {
  return text(value) ?? undefined;
}

function required(value: unknown, label: string): string {
  const clean = text(value);
  if (!clean) throw new Error(`${label} es obligatorio`);
  return clean;
}

export function listCrm(userId: string, table: CrmTable): CrmRow[] {
  return loadCrm(userId, table).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}

export function createCrm(
  userId: string,
  table: CrmTable,
  data: Record<string, unknown>,
): CrmRow {
  const at = nowIso();
  const base = { id: uid(), createdAt: at, updatedAt: at };
  const rows = loadCrm(userId, table);

  let row: CrmRow;
  switch (table) {
    case "clients":
      row = {
        ...base,
        name: required(data.name, "El nombre"),
        company: text(data.company),
        email: text(data.email),
        phone: text(data.phone),
        status: opt(data.status) ?? "activo",
        notes: text(data.notes),
      };
      break;
    case "contacts":
      row = {
        ...base,
        clientId: text(data.clientId),
        name: required(data.name, "El nombre"),
        email: text(data.email),
        phone: text(data.phone),
        role: text(data.role),
        status: opt(data.status) ?? "activo",
        notes: text(data.notes),
      };
      break;
    case "campaigns":
      row = {
        ...base,
        name: required(data.name, "El nombre"),
        channel: opt(data.channel) ?? "email",
        status: opt(data.status) ?? "borrador",
        budget: text(data.budget),
        notes: text(data.notes),
      };
      break;
  }

  saveCrm(userId, table, [row, ...rows]);
  return row;
}

export function updateCrm(
  userId: string,
  table: CrmTable,
  data: Record<string, unknown>,
): CrmRow {
  const id = required(data.id, "El id");
  let updated: CrmRow | null = null;

  const rows = loadCrm(userId, table).map((row) => {
    if (row.id !== id) return row;

    const patch: Record<string, unknown> = { ...row };
    if ("name" in data) patch.name = required(data.name, "El nombre");
    if ("company" in data) patch.company = text(data.company);
    if ("email" in data) patch.email = text(data.email);
    if ("phone" in data) patch.phone = text(data.phone);
    if ("role" in data) patch.role = text(data.role);
    if ("clientId" in data) patch.clientId = text(data.clientId);
    if ("channel" in data) patch.channel = opt(data.channel) ?? "email";
    if ("budget" in data) patch.budget = text(data.budget);
    if ("notes" in data) patch.notes = text(data.notes);
    if ("status" in data) {
      patch.status =
        opt(data.status) ?? (table === "campaigns" ? "borrador" : "activo");
    }
    patch.updatedAt = nowIso();

    updated = patch as CrmRow;
    return updated;
  });

  if (!updated) {
    throw new Error(
      table === "clients"
        ? "Cliente no encontrado"
        : table === "contacts"
          ? "Contacto no encontrado"
          : "Campaña no encontrada",
    );
  }
  saveCrm(userId, table, rows);
  return updated;
}

export function deleteCrm(
  userId: string,
  table: CrmTable,
  data: Record<string, unknown>,
): { id: string } {
  const id = required(data.id, "El id");
  const rows = loadCrm(userId, table);
  const next = rows.filter((row) => row.id !== id);
  if (next.length === rows.length) {
    throw new Error(
      table === "clients"
        ? "Cliente no encontrado"
        : table === "contacts"
          ? "Contacto no encontrado"
          : "Campaña no encontrada",
    );
  }
  saveCrm(userId, table, next);
  return { id };
}

// ---------------------------------------------------------------------------
// Actividad
// ---------------------------------------------------------------------------

export interface ActivityItem {
  id: string;
  toolSlug: string;
  toolTitle: string;
  summary: string | null;
  createdAt: string;
}

function activityKey(userId: string): string {
  return userKey(userId, "activity");
}

function loadActivity(userId: string): ActivityItem[] {
  return readJson<ActivityItem[]>(activityKey(userId), []);
}

function buildSummary(result: ToolRunResult): string {
  if (typeof result.score === "number") {
    return `Puntuación ${result.score}/100`;
  }
  if (typeof result.prompt === "string" && result.prompt.trim()) {
    return result.prompt.trim().slice(0, 180);
  }
  if (typeof result.text === "string" && result.text.trim()) {
    return result.text.trim().slice(0, 180);
  }
  if (result.data !== undefined) {
    try {
      return JSON.stringify(result.data).slice(0, 180);
    } catch {
      return "Resultado generado";
    }
  }
  return "Ejecución completada";
}

export function logActivity(
  userId: string,
  tool: { slug: string; title: string },
  result: ToolRunResult,
): ActivityItem {
  const item: ActivityItem = {
    id: uid(),
    toolSlug: tool.slug,
    toolTitle: tool.title,
    summary: buildSummary(result),
    createdAt: nowIso(),
  };
  writeJson(activityKey(userId), [item, ...loadActivity(userId)]);
  return item;
}

export function listActivity(
  userId: string,
  options: { limit?: number; offset?: number } = {},
): ActivityItem[] {
  const { limit = 50, offset = 0 } = options;
  return loadActivity(userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(offset, offset + limit);
}

export function activityCount(userId: string): number {
  return loadActivity(userId).length;
}

// ---------------------------------------------------------------------------
// Contadores
// ---------------------------------------------------------------------------

export interface LocalStats {
  tools: number;
  clients: number;
  contacts: number;
  campaigns: number;
  projects: number;
  runs: number;
}

export function getLocalStats(userId: string, tools: number): LocalStats {
  return {
    tools,
    clients: loadCrm(userId, "clients").length,
    contacts: loadCrm(userId, "contacts").length,
    campaigns: loadCrm(userId, "campaigns").length,
    projects: projectCount(userId),
    runs: activityCount(userId),
  };
}
