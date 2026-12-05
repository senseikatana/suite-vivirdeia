/**
 * Persistencia local del build estático.
 *
 * Todo se guarda en `localStorage` bajo claves con prefijo `suite:` y aislado
 * por usuario. No hay servidor: esta es la "base de datos".
 */

export const KEYS = {
  users: "suite:users",
  session: "suite:session",
  ai: "suite:ai",
} as const;

/** Clave por usuario y colección (proyectos, crm, actividad…). */
export function userKey(userId: string, name: string): string {
  return `suite:user:${userId}:${name}`;
}

export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Sin espacio o modo privado: la app sigue funcionando en memoria.
  }
}

export function removeKey(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignorar */
  }
}

export function uid(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}
