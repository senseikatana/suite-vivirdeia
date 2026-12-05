import { defineMiddleware } from "astro:middleware";
import { getAuth } from "@/Platform/Auth/Auth";
import { getEnv } from "@/Platform/Env/Env";
import { defaultLocale, localizePath, stripLocale, type Locale } from "@/i18n";

/**
 * Rutas públicas (no requieren sesión). Se comparan SIN el prefijo de idioma.
 * Las rutas /api/* sin sesión devuelven 401 JSON, nunca un redirect HTML.
 */
const PUBLIC_PREFIXES = [
  "/login",
  "/register",
  "/support",
  "/api/auth",
  "/api/health",
  "/api/public",
  "/api/telegram",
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

function withLocale(response: Response, locale: Locale): Response {
  const hardened = harden(response);
  // El idioma se propaga a los enlaces de idioma sin pasar por el servidor.
  hardened.headers.set("content-language", locale);
  return hardened;
}

/**
 * Localiza la URL de la petición:
 * - `/en/projects` → renderiza `/projects` con `locals.locale = "en"`.
 * - `/es/projects` → redirige a `/projects` (el español no lleva prefijo).
 * - `/projects` → español por defecto.
 *
 * `context.rewrite()` vuelve a ejecutar el middleware con la URL interna
 * (`/support`), así que el idioma se resuelve desde `originPathname` (la URL
 * original, `/en/support`) para no perderlo en la reescritura.
 */
export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname, search } = context.url;
  const { locale } = stripLocale(context.originPathname || pathname);
  const internalPath = stripLocale(pathname).pathname;
  context.locals.locale = locale;

  // El español nunca se prefija: canonicaliza `/es/...` → `/...`.
  if (locale === defaultLocale && internalPath !== pathname) {
    return harden(context.redirect(`${internalPath}${search}`, 301));
  }

  const isAuthPage = AUTH_PAGES.has(internalPath);

  if (
    context.request.method === "OPTIONS" ||
    (isPublic(internalPath) && !isAuthPage)
  ) {
    // Las páginas públicas también existen en `/ca`, `/en` y `/fr`; solo las
    // rutas de API se sirven sin prefijo.
    if (
      !internalPath.startsWith("/api/") &&
      locale !== defaultLocale &&
      internalPath !== pathname
    ) {
      return withLocale(
        await context.rewrite(`${internalPath}${search}`),
        locale,
      );
    }
    return withLocale(await next(), locale);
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
    if (locale !== defaultLocale && internalPath !== pathname) {
      return withLocale(
        await context.rewrite(`${internalPath}${search}`),
        locale,
      );
    }
    return withLocale(await next(), locale);
  }

  if (authenticated) {
    // Reescritura al idioma: la ruta interna no lleva prefijo.
    if (locale !== defaultLocale && internalPath !== pathname) {
      return withLocale(
        await context.rewrite(`${internalPath}${search}`),
        locale,
      );
    }
    return withLocale(await next(), locale);
  }

  if (internalPath.startsWith("/api/")) {
    return withLocale(
      new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "content-type": "application/json" },
      }),
      locale,
    );
  }

  // URLs limpias: nada de `?next=`. Tras entrar se va siempre al inicio.
  return harden(context.redirect(localizePath(locale, "/login")));
});
