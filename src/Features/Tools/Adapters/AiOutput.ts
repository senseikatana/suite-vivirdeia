/**
 * Validación y coerción de la salida de la IA.
 *
 * Los modelos devuelven JSON "casi correcto": números como strings, arrays
 * donde se espera objeto, severidades inventadas. Estas funciones normalizan
 * sin lanzar, para que un campo raro no tire toda la respuesta.
 */

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function asArray<T = unknown>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

/** Array de strings, descartando vacíos y no-strings. */
export function asStringList(value: unknown): string[] {
  return asArray(value)
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter(Boolean);
}

export function asString(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean")
    return String(value);
  return fallback;
}

export function asNumber(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** Puntuación entera 0–100. Cualquier valor fuera de rango o no numérico → 0. */
export function clampScore(value: unknown): number {
  const n = asNumber(value, 0);
  return Math.max(0, Math.min(100, Math.round(n)));
}

/** Fuerza un valor dentro de un conjunto permitido. */
export function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  const v = asString(value).toLowerCase();
  return (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}
