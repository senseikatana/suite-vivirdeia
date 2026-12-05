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

/** Páginas que, con sesión, deben redirigir al panel (`/`). */
const AUTH_PAGES = new Set(["/login", "/register"]);

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy":
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Strict-Transport-Security": "max-age=31536000",
};

/** Añade cabeceras de seguridad sin tocar el cuerpo ni las cookies. */
function harden(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(name)) headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function isPublic(pathname: string): boolean {
  return PUBLIC_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;
  const isAuthPage = AUTH_PAGES.has(pathname);

  if (
    context.request.method === "OPTIONS" ||
    (isPublic(pathname) && !isAuthPage)
  ) {
    return harden(await next());
  }

  // Las páginas de login/registro resuelven la sesión para redirigir al panel
  // si ya hay una sesión activa; el resto de rutas la exigen.
  let authenticated = false;
  try {
    const auth = getAuth(getEnv(context.locals));
    const resolved = await auth.api.getSession({
      headers: context.request.headers,
    });

    if (resolved?.user && resolved.session) {
      authenticated = true;
      context.locals.user = {
        id: resolved.user.id,
        email: resolved.user.email,
        name: resolved.user.name,
      };
      context.locals.session = {
        id: resolved.session.id,
        userId: resolved.user.id,
      };
    }
  } catch (err) {
    console.error("[middleware] no se pudo resolver la sesión", err);
  }

  if (isAuthPage) {
    return harden(await next());
  }

  if (authenticated) {
    return harden(await next());
  }

  if (pathname.startsWith("/api/")) {
    return harden(
      new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "content-type": "application/json" },
      }),
    );
  }

  // URLs limpias: nada de `?next=`. Tras entrar se va siempre al inicio.
  return harden(context.redirect("/login"));
});
