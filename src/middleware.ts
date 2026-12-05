import { defineMiddleware } from "astro:middleware";
import { getAuth } from "@/lib/server/auth";
import { getEnv } from "@/lib/server/env";

/**
 * Rutas públicas (no requieren sesión). Todo lo demás redirige a /login.
 * Las rutas /api/* sin sesión devuelven 401 JSON, nunca un redirect HTML.
 */
const PUBLIC_PREFIXES = [
  "/login",
  "/register",
  "/api/auth",
  "/api/health",
  "/_astro",
  "/_image",
  "/@vite",
  "/@fs",
  "/node_modules",
  "/src",
  "/favicon",
  "/robots.txt",
];

function isPublic(pathname: string): boolean {
  return PUBLIC_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;

  if (context.request.method === "OPTIONS" || isPublic(pathname)) {
    return next();
  }

  try {
    const auth = getAuth(getEnv(context.locals));
    const resolved = await auth.api.getSession({
      headers: context.request.headers,
    });

    if (resolved?.user && resolved.session) {
      context.locals.user = {
        id: resolved.user.id,
        email: resolved.user.email,
        name: resolved.user.name,
      };
      context.locals.session = {
        id: resolved.session.id,
        userId: resolved.user.id,
      };
      return next();
    }
  } catch (err) {
    console.error("[middleware] no se pudo resolver la sesión", err);
  }

  if (pathname.startsWith("/api/")) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  }

  const nextPath = `${pathname}${context.url.search}`;
  return context.redirect(`/login?next=${encodeURIComponent(nextPath)}`);
});
