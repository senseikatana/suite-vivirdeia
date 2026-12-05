import es from "./locales/es.json";
import ca from "./locales/ca.json";
import en from "./locales/en.json";
import fr from "./locales/fr.json";

/** Idiomas soportados. El español es el idioma por defecto (sin prefijo). */
export const locales = ["es", "ca", "en", "fr"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "es";

export type Messages = typeof es;
export type TranslateParams = Record<string, string | number>;

const messages: Record<Locale, Messages> = { es, ca, en, fr };

/** ¿Es un código de idioma soportado? */
export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && locales.includes(value as Locale);
}

/**
 * Separa el prefijo de idioma de un pathname.
 *
 * `/en/projects` → `{ locale: "en", pathname: "/projects" }`
 * `/projects`    → `{ locale: "es", pathname: "/projects" }`
 */
export function stripLocale(pathname: string): {
  locale: Locale;
  pathname: string;
} {
  const segment = pathname.split("/")[1] ?? "";
  if (!isLocale(segment)) {
    return { locale: defaultLocale, pathname };
  }

  const rest = pathname.slice(segment.length + 1);
  return {
    locale: segment,
    pathname: rest === "" ? "/" : rest.startsWith("/") ? rest : `/${rest}`,
  };
}

/** Prefija una ruta interna con el idioma indicado. */
export function localizePath(locale: Locale, path: string): string {
  const match = path.match(/^([^?#]*)([?#].*)?$/);
  const base = match?.[1] || "/";
  const suffix = match?.[2] ?? "";

  const clean = base.startsWith("/") ? base : `/${base}`;
  const { pathname } = stripLocale(clean);

  if (locale === defaultLocale) return `${pathname || "/"}${suffix}`;
  if (pathname === "/") return `/${locale}${suffix}`;
  return `/${locale}${pathname}${suffix}`;
}

/** Diccionario completo de un idioma (con español como respaldo). */
export function getMessages(locale: Locale): Messages {
  return messages[locale] ?? messages[defaultLocale];
}

function readPath(source: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((acc, part) => {
    if (!acc || typeof acc !== "object") return undefined;
    return (acc as Record<string, unknown>)[part];
  }, source);
}

/**
 * Traductor con claves anidadas: `t("nav.projects")`.
 * Si falta una clave en el idioma activo, usa el español.
 */
export function createTranslator(locale: Locale) {
  const dictionary = getMessages(locale);
  const fallback = messages[defaultLocale];

  return (key: string, params?: TranslateParams): string => {
    const value = readPath(dictionary, key) ?? readPath(fallback, key);

    if (typeof value !== "string") return key;
    if (!params) return value;

    return value.replace(/\{(\w+)\}/g, (_match, name: string) =>
      params[name] === undefined ? `{${name}}` : String(params[name]),
    );
  };
}

export type Translator = ReturnType<typeof createTranslator>;

/** Locale BCP-47 para `Intl`. */
export function intlLocale(locale: Locale): string {
  switch (locale) {
    case "ca":
      return "ca-ES";
    case "en":
      return "en-GB";
    case "fr":
      return "fr-FR";
    default:
      return "es-ES";
  }
}

/** Formatea fechas con el idioma activo. */
export function formatDate(
  locale: Locale,
  date: Date,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(intlLocale(locale), options).format(date);
}

/** Ruta localizada a partir de `Astro.url.pathname` (sin prefijo). */
export function currentPath(pathname: string): string {
  return stripLocale(pathname).pathname;
}
