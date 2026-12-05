/**
 * Lectura de una URL existente para obtener contexto de rediseño.
 *
 * Sin dependencias ni navegador: descarga el HTML, extrae la estructura
 * (título, descripción, encabezados, navegación, botones, texto) y devuelve un
 * resumen compacto. Portable: usa `fetch` global (Workers y Node 22).
 *
 * Límites de seguridad: solo http(s), timeout de 9 s y recorte del cuerpo para
 * no cargar páginas enormes en memoria.
 */

export interface SiteLink {
  href: string;
  label: string;
}

export interface SiteHeading {
  level: number;
  text: string;
}

export interface SiteContext {
  ok: boolean;
  url: string;
  finalUrl?: string;
  title?: string;
  description?: string;
  siteName?: string;
  lang?: string;
  headings: SiteHeading[];
  links: SiteLink[];
  buttons: string[];
  forms: number;
  images: number;
  text: string;
  error?: string;
}

const MAX_BYTES = 400_000;
const MAX_TEXT = 5_000;

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  ldquo: "“",
  rdquo: "”",
  euro: "€",
  copy: "©",
  reg: "®",
};

function decodeEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec) =>
      String.fromCodePoint(Number.parseInt(dec, 10)),
    )
    .replace(
      /&([a-z]+);/gi,
      (match, name) => ENTITIES[name.toLowerCase()] ?? match,
    );
}

function cleanText(input: string): string {
  return decodeEntities(input.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function firstMatch(html: string, re: RegExp): string | undefined {
  const match = html.match(re);
  return match ? cleanText(match[1] ?? "") : undefined;
}

function metaContent(html: string, key: string): string | undefined {
  // Acepta name="..." y property="..." en cualquier orden.
  const patterns = [
    new RegExp(
      `<meta[^>]+(?:name|property)=["']${key}["'][^>]+content=["']([^"']*)["']`,
      "i",
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']*)["'][^>]+(?:name|property)=["']${key}["']`,
      "i",
    ),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return decodeEntities(m[1]).trim();
  }
  return undefined;
}

function resolveLinks(html: string, base: string): SiteLink[] {
  const links: SiteLink[] = [];
  const re = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  const seen = new Set<string>();

  while ((match = re.exec(html)) && links.length < 40) {
    const rawHref = decodeEntities(match[1] ?? "").trim();
    if (!rawHref || rawHref.startsWith("#")) continue;
    if (/^(javascript|mailto|tel|data):/i.test(rawHref)) continue;

    let href: string;
    try {
      href = new URL(rawHref, base).toString();
    } catch {
      continue;
    }
    if (seen.has(href)) continue;
    seen.add(href);

    const label = cleanText(match[2] ?? "").slice(0, 80);
    if (!label) continue;
    links.push({ href, label });
  }
  return links;
}

function extractButtons(html: string): string[] {
  const out: string[] = [];
  const re = /<button\b[^>]*>([\s\S]*?)<\/button>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) && out.length < 25) {
    const text = cleanText(match[1] ?? "").slice(0, 60);
    if (text && !out.includes(text)) out.push(text);
  }
  return out;
}

function countMatches(html: string, re: RegExp): number {
  return (html.match(re) ?? []).length;
}

/** Valida y normaliza una URL http(s). Lanza con un mensaje legible. */
export function normalizeHttpUrl(value: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(value.trim());
  } catch {
    throw new Error("La URL no es válida.");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Solo se admiten URLs http o https.");
  }
  return parsed;
}

/**
 * Función de transporte. En el servidor es `fetch`; en el navegador se puede
 * pasar un wrapper que reintente vía proxy CORS.
 */
export type SiteFetcher = (
  url: string,
  init?: RequestInit,
) => Promise<Response>;

/** Descarga y resume una página. Nunca lanza: devuelve `{ ok:false, error }`. */
export async function fetchSiteContext(
  rawUrl: string,
  fetcher: SiteFetcher = fetch,
): Promise<SiteContext> {
  const empty: SiteContext = {
    ok: false,
    url: rawUrl,
    headings: [],
    links: [],
    buttons: [],
    forms: 0,
    images: 0,
    text: "",
  };

  let parsed: URL;
  try {
    parsed = normalizeHttpUrl(rawUrl);
  } catch (err) {
    return {
      ...empty,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9_000);

  try {
    const res = await fetcher(parsed.toString(), {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "user-agent":
          "Mozilla/5.0 (compatible; MiSuiteBot/1.0; +redesign-context)",
        accept: "text/html,application/xhtml+xml",
      },
    });

    if (!res.ok) {
      return { ...empty, error: `La página respondió HTTP ${res.status}.` };
    }

    const type = res.headers.get("content-type") ?? "";
    if (type && !/html|xml/i.test(type)) {
      return {
        ...empty,
        error: `El contenido no es HTML (${type.split(";")[0]}).`,
      };
    }

    const raw = (await res.text()).slice(0, MAX_BYTES);
    // Se conserva la URL solicitada: con proxies CORS `res.url` sería el proxy.
    const finalUrl = parsed.toString();
    const base = finalUrl;

    const withoutNoise = raw
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
      .replace(/<template[\s\S]*?<\/template>/gi, " ");

    const title =
      firstMatch(raw, /<title[^>]*>([\s\S]*?)<\/title>/i) ??
      metaContent(raw, "og:title");
    const description =
      metaContent(raw, "description") ??
      metaContent(raw, "og:description") ??
      metaContent(raw, "twitter:description");
    const siteName = metaContent(raw, "og:site_name");
    const lang = raw.match(/<html[^>]+lang=["']([^"']+)["']/i)?.[1];

    const headings: SiteHeading[] = [];
    const headingRe = /<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
    let hm: RegExpExecArray | null;
    while ((hm = headingRe.exec(withoutNoise)) && headings.length < 40) {
      const text = cleanText(hm[2] ?? "").slice(0, 160);
      if (text) headings.push({ level: Number(hm[1]), text });
    }

    const bodyText = cleanText(
      withoutNoise
        .replace(/<head[\s\S]*?<\/head>/gi, " ")
        .replace(/<[^>]+>/g, " "),
    ).slice(0, MAX_TEXT);

    return {
      ok: true,
      url: parsed.toString(),
      finalUrl,
      title,
      description,
      siteName,
      lang,
      headings,
      links: resolveLinks(withoutNoise, base),
      buttons: extractButtons(withoutNoise),
      forms: countMatches(withoutNoise, /<form\b/gi),
      images: countMatches(withoutNoise, /<img\b/gi),
      text: bodyText,
    };
  } catch (err) {
    const message =
      err instanceof Error && err.name === "AbortError"
        ? "La página tardó demasiado en responder."
        : err instanceof TypeError ||
            (err instanceof Error && /fetch/i.test(err.message))
          ? "No se pudo conectar con la URL. Comprueba que el sitio esté accesible."
          : err instanceof Error
            ? err.message
            : String(err);
    return { ...empty, error: message };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Serializa el contexto a texto compacto para inyectarlo en un prompt.
 * Prioriza lo estructural (título, encabezados, navegación) sobre el texto.
 */
export function siteContextToPrompt(ctx: SiteContext): string {
  if (!ctx.ok) return "";

  const lines: string[] = [];
  const name = ctx.siteName ? `${ctx.siteName}` : (ctx.title ?? "Sin título");
  lines.push(`- URL: ${ctx.finalUrl ?? ctx.url}`);
  lines.push(`- Nombre / título: ${name}`);
  if (ctx.description) lines.push(`- Descripción: ${ctx.description}`);
  if (ctx.lang) lines.push(`- Idioma: ${ctx.lang}`);

  if (ctx.headings.length) {
    lines.push("- Jerarquía de encabezados:");
    for (const h of ctx.headings.slice(0, 20)) {
      lines.push(`  - H${h.level}: ${h.text}`);
    }
  }

  if (ctx.links.length) {
    lines.push("- Enlaces principales (etiqueta → href):");
    for (const link of ctx.links.slice(0, 20)) {
      lines.push(`  - ${link.label} → ${link.href}`);
    }
  }

  if (ctx.buttons.length) {
    lines.push(`- Botones/acciones visibles: ${ctx.buttons.join(" · ")}`);
  }
  lines.push(`- Formularios: ${ctx.forms} · Imágenes: ${ctx.images}`);

  if (ctx.text) {
    lines.push("- Texto visible (recortado):");
    lines.push(ctx.text);
  }

  return lines.join("\n");
}
