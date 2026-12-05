import { createAuthClient } from "better-auth/client";

/**
 * Cliente de Better Auth en el navegador. Apunta al Worker de backend, que es
 * quien posee el secreto de sesión y la conexión a Neon.
 *
 * La cookie de sesión viaja con `credentials: "include"` y el Worker debe tener
 * `APP_ORIGIN` (el origen de este frontend) en `trustedOrigins` + CORS.
 */
export const authClient = createAuthClient({
  baseURL: import.meta.env.PUBLIC_API_URL,
});

export const { useSession, signIn, signOut, signUp } = authClient;
