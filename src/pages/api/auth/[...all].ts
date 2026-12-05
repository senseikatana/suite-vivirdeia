import type { APIRoute } from "astro";
import { getAuth } from "@/Platform/Auth/Auth";
import { getEnv } from "@/Platform/Env/Env";

/**
 * Delegación completa de Better Auth (`/api/auth/*`) al handler oficial.
 * En Node y en Workers funciona igual: recibe un `Request` y devuelve `Response`.
 */
export const ALL: APIRoute = ({ request, locals }) =>
  getAuth(getEnv(locals)).handler(request);
