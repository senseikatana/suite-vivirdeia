/**
 * Acceso tipado a las respuestas del Wizard.
 *
 * El contrato `ToolAnswers` es deliberadamente laxo (string | number | boolean
 * | string[]). Cada `run()` lo normaliza con estos helpers en vez de repartir
 * casts por todo el código.
 */
import type { ToolAnswers } from "@workers/lib/types";

/** Error de validación de respuesta (se traduce a 422 en la ruta). */
export class AnswerError extends Error {
  constructor(
    readonly field: string,
    message: string,
  ) {
    super(message);
    this.name = "AnswerError";
  }
}

/** Como string recortado. Arrays se unen por comas; números/booleanos se stringifican. */
export function str(answers: ToolAnswers, key: string, fallback = ""): string {
  const v = answers[key];
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return v.map(String).join(", ");
  return fallback;
}

/** Como string obligatorio. Lanza `AnswerError` si viene vacío. */
export function reqStr(answers: ToolAnswers, key: string): string {
  const v = str(answers, key);
  if (!v) throw new AnswerError(key, `El campo "${key}" es obligatorio`);
  return v;
}

/** Como lista de strings no vacíos. */
export function list(answers: ToolAnswers, key: string): string[] {
  const v = answers[key];
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v === "string" && v.trim()) return [v.trim()];
  return [];
}

/** Como número finito (acepta coma decimal y unidades tipo "1.500"). */
export function num(answers: ToolAnswers, key: string, fallback = 0): number {
  const v = answers[key];
  let n = NaN;
  if (typeof v === "number") n = v;
  else if (typeof v === "string") {
    const cleaned = v
      .replace(/[^\d.,-]/g, "")
      .replace(/\.(?=\d{3}\b)/g, "")
      .replace(",", ".");
    n = Number(cleaned);
  }
  return Number.isFinite(n) ? n : fallback;
}

/** Como booleano (acepta "true", "1", "sí", "yes"). */
export function bool(answers: ToolAnswers, key: string): boolean {
  const v = answers[key];
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") {
    return ["true", "1", "si", "sí", "yes", "on"].includes(
      v.trim().toLowerCase(),
    );
  }
  return false;
}
