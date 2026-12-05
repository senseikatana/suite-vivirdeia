/**
 * Política de acceso a la bandeja del equipo.
 *
 * No depende de la base de datos: recibe la allowlist y el `ownerId` ya
 * resueltos. Así se puede probar sin Neon y el controlador no decide permisos.
 */

/**
 * Normaliza la allowlist de agentes (`SUPPORT_AGENT_EMAILS`).
 *
 * Acepta una lista separada por comas; recorta espacios, pasa a minúsculas y
 * descarta entradas vacías. Una lista vacía significa «solo el dueño de los
 * datos».
 */
export function parseSupportAgentEmails(value?: string): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.length > 0);
}

/** Comprueba si un email está en la allowlist (comparación sin mayúsculas). */
export function isSupportAgentEmail(email: string, allow: string[]): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return allow.includes(normalized);
}

/**
 * Decide si un usuario de la sesión puede usar la bandeja.
 *
 * Reglas:
 * 1. Email en la allowlist → agente.
 * 2. Si no, solo el dueño de los datos (`ownerId`), que conserva acceso
 *    aunque la allowlist esté vacía o mal escrita.
 * 3. Cualquier otra cuenta queda fuera.
 */
export function isSupportAgentFor(input: {
  user: { id: string; email: string };
  allow: string[];
  ownerId: string | null;
}): boolean {
  if (isSupportAgentEmail(input.user.email, input.allow)) return true;
  return Boolean(input.ownerId && input.user.id === input.ownerId);
}
