/**
 * Modelo y serialización del contexto de una web existente.
 *
 * Capa `Domain`: tipos puros y formateo para el prompt. La descarga HTTP vive
 * en `Adapters/SiteReader.ts`.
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
