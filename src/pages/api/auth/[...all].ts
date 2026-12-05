import type { APIRoute } from "astro";
import { getAuth } from "@/lib/server/auth";
import { getEnv } from "@/lib/server/env";

/**
 * Delegación completa de Better Auth (`/api/auth/*`) al handler oficial.
 * En Node y en Workers funciona igual: recibe un `Request` y devuelve `Response`.
 */
export const ALL: APIRoute = ({ request, locals }) =>
  getAuth(getEnv(locals)).handler(request);
