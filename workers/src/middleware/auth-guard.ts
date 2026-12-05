import type { Context } from "hono";
import type { Session, User } from "better-auth";
import { createAuth } from "../auth";
import type { Bindings } from "../types";

export interface AuthSession {
  session: Session;
  user: User;
}

/**
 * Resuelve la sesión a partir de la cookie del request. Es el ÚNICO punto de
 * verificación de autenticación: toda ruta protegida debe pasar por aquí y no
 * confiar jamás en un `userId` enviado por el cliente.
 */
export async function getAuthSession(
  c: Context<{ Bindings: Bindings }>,
): Promise<AuthSession | null> {
  const auth = createAuth(c.env);
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  return session?.session && session.user ? (session as AuthSession) : null;
}
