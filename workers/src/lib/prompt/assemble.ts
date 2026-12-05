/**
 * Ensamblador de prompts (DRY).
 *
 * Convierte el `ToolContext` (respuestas del Wizard + metadata) en un prompt
 * DENSO y estructurado, pensado para generadores de código o para alimentar a
 * un modelo experto.
 *
 * Principios:
 * - Un único lugar define el formato (headers, listas, extras) y el bloque
 *   técnico. Las herramientas aportan `sections` y `overrides`, nunca la
 *   plantilla.
 * - Las secciones son estables y ordenadas para que el modelo las respete.
 * - Nada de marketing: requisitos técnicos verificables (RLS, tipos, errores).
 */
import type { Question, ToolAnswers } from "../types";

/** Claves canónicas del generador de apps (mapean 1:1 a secciones). */
export const PROMPT_KEYS = {
  idea: "idea",
  type: "tipo",
  mustHave: "must_have",
  sector: "sector",
  users: "usuarios",
  integrations: "integraciones",
  data: "datos",
  design: "diseno",
} as const;

export type PromptKey = (typeof PROMPT_KEYS)[keyof typeof PROMPT_KEYS];

/** Una sección del prompt: clave de respuesta + título visible. */
export interface PromptSection {
  key: string;
  title: string;
}

/** Stack objetivo del proyecto (se inyecta en REQUISITOS TÉCNICOS). */
export interface StackSpec {
  frontend: string;
  ui: string;
  backend: string;
  database: string;
  auth: string;
  ai: string;
  deploy: string;
}

export const DEFAULT_STACK: StackSpec = {
  frontend:
    'Astro 7 (output estático) + View Transitions (ClientRouter) con islas Vue 3 (Composition API, <script setup lang="ts">)',
  ui: "TailwindCSS v4 + shadcn-vue (tokens CSS, dark mode por clase `.dark`)",
  backend:
    "Cloudflare Workers + Hono; validación de entrada y CORS restringido al origen del frontend",
  database:
    "Neon (Postgres serverless) vía Drizzle ORM con driver HTTP (@neondatabase/serverless + drizzle-orm/neon-http); migraciones con drizzle-kit",
  auth: "Better Auth (sesiones en cookie HttpOnly, `trustedOrigins`), verificación de sesión en cada ruta protegida",
  ai: "Cliente modular por AI_PROVIDER (openai | groq | anthropic | ollama) con `completeJson<T>()` y salida JSON estricta",
  deploy:
    "Cloudflare Pages (frontend) + Workers (backend); secretos con `wrangler secret put`",
};

/** Secciones por defecto (generador de apps). */
export const DEFAULT_SECTIONS: PromptSection[] = [
  { key: PROMPT_KEYS.idea, title: "IDEA" },
  { key: PROMPT_KEYS.type, title: "TIPO DE PRODUCTO" },
  { key: PROMPT_KEYS.mustHave, title: "MUST-HAVE (imprescindible)" },
  { key: PROMPT_KEYS.sector, title: "SECTOR" },
  { key: PROMPT_KEYS.users, title: "USUARIOS" },
  { key: PROMPT_KEYS.integrations, title: "INTEGRACIONES" },
  { key: PROMPT_KEYS.data, title: "MODELO DE DATOS" },
  { key: PROMPT_KEYS.design, title: "DISEÑO / UX" },
];

export interface AssembleOptions {
  /** Metadata de la herramienta (para el header). */
  tool?: { slug: string; title: string; description: string; category: string };
  /** Preguntas originales (para recuperar labels legibles de las respuestas). */
  questions?: readonly Question[];
  /** Stack objetivo; por defecto `DEFAULT_STACK`. */
  stack?: Partial<StackSpec>;
  /** Secciones propias de la herramienta (reemplazan las de por defecto). */
  sections?: readonly PromptSection[];
  /** Overrides por clave de sección. */
  overrides?: Record<string, string>;
  /**
   * Bloque de requisitos técnicos:
   * - `undefined` → usa `renderTechnical(stack)`
   * - `false`     → lo omite (herramientas no técnicas)
   * - `string`    → lo reemplaza
   */
  technical?: string | false;
  technicalHeading?: string;
  /** Frase introductoria; por defecto, la de "ingeniero senior". */
  intro?: string;
}

/**
 * Ensambla el prompt completo. Devuelve un string listo para usar como mensaje
 * `user` (o como cuerpo del prompt del generador).
 */
export function assemblePrompt(
  ctx: { answers: ToolAnswers },
  opts: AssembleOptions = {},
): string {
  const { answers } = ctx;
  const stack: StackSpec = { ...DEFAULT_STACK, ...opts.stack };
  const overrides = opts.overrides ?? {};
  const sections = opts.sections ?? DEFAULT_SECTIONS;

  const blocks: string[] = [];

  for (const section of sections) {
    const value = overrides[section.key] ?? renderAnswer(answers[section.key]);
    if (!value) continue;
    blocks.push(`## ${section.title}\n${value}`);
  }

  if (opts.technical !== false) {
    const technical =
      (typeof opts.technical === "string" ? opts.technical : undefined) ??
      overrides["tecnicos"] ??
      renderTechnical(stack);
    blocks.push(
      `## ${opts.technicalHeading ?? "REQUISITOS TÉCNICOS (OBLIGATORIOS)"}\n${technical}`,
    );
  }

  const extras = renderExtras(answers, sections, opts.questions);
  if (extras) blocks.push(`## CONTEXTO ADICIONAL\n${extras}`);

  const intro =
    opts.intro ??
    "Actúa como un ingeniero de software senior. Genera una aplicación COMPLETA y funcional. No expliques: entrega código listo para producción.";
  const header = opts.tool
    ? `# ${opts.tool.title}\n_${opts.tool.description}_\n\n${intro}\n`
    : `${intro}\n`;

  return `${header}\n${blocks.join("\n\n")}\n`;
}

/**
 * REQUISITOS TÉCNICOS: stack + reglas de seguridad verificables.
 * Se mantiene DRY: cualquier herramienta hereda estas reglas sin repetirlas.
 */
export function renderTechnical(stack: StackSpec): string {
  return [
    "**Stack obligatorio (no sustituir):**",
    `- Frontend: ${stack.frontend}.`,
    `- UI: ${stack.ui}.`,
    `- Backend/API: ${stack.backend}.`,
    `- Base de datos: ${stack.database}.`,
    `- Auth: ${stack.auth}.`,
    `- IA: ${stack.ai}.`,
    `- Despliegue: ${stack.deploy}.`,
    "",
    "**Seguridad y datos (no negociable):**",
    "- Toda ruta protegida verifica la sesión en el servidor; nunca se acepta un `userId`/`owner_id` enviado por el cliente: se deriva de la sesión.",
    "- Row-Level Security: cada tabla de dominio incluye `owner_id uuid NOT NULL REFERENCES user(id) ON DELETE CASCADE`; habilita `ENABLE ROW LEVEL SECURITY` y una política `USING (owner_id = current_setting('app.user_id')::uuid)` (o el claim equivalente del token), además de la verificación en la capa de aplicación.",
    "- Validación de entrada en el borde (esquema por endpoint); rechaza payloads no conformes con 422.",
    "- Secretos solo en variables de entorno del Worker (`wrangler secret put`); nunca en el bundle del cliente ni en la DB en claro (cifrado AES-256-GCM cuando se persistan).",
    "- Webhooks salientes firmados con HMAC-SHA256; verificación en tiempo constante.",
    "- Tipado estricto de extremo a extremo: `strict`, sin `any`; tipos compartidos en un único contrato.",
    "- Errores normalizados (JSON `{ ok, error }`) sin filtrar detalles internos ni claves.",
    "",
    "**Calidad:**",
    "- Código en TypeScript con imports relativos correctos; sin dependencias muertas.",
    "- Migraciones SQL versionadas; nada de cambios manuales en producción.",
    "- Estructura modular: añadir una herramienta/ruta no debe requerir tocar las existentes (Open/Closed).",
  ].join("\n");
}

/** Renderiza una respuesta (string | number | boolean | string[]) a texto. */
export function renderAnswer(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (Array.isArray(value)) {
    const items = value.map((v) => String(v).trim()).filter(Boolean);
    return items.length ? items.map((v) => `- ${v}`).join("\n") : "";
  }
  if (typeof value === "boolean") return value ? "Sí" : "No";
  return String(value).trim();
}

/**
 * Recoge las respuestas que NO son de sección y las presenta como
 * "label: valor". Mantiene el ensamblador DRY: las preguntas extra de una
 * herramienta aparecen sin tocar la plantilla.
 */
function renderExtras(
  answers: ToolAnswers,
  sections: readonly PromptSection[],
  questions?: readonly Question[],
): string {
  const covered = new Set(sections.map((s) => s.key));
  covered.add("tecnicos");
  const labelById = new Map<string, string>();
  for (const q of questions ?? []) labelById.set(q.id, q.label);

  const lines: string[] = [];
  for (const [id, value] of Object.entries(answers)) {
    if (covered.has(id)) continue;
    const rendered = renderAnswer(value);
    if (!rendered) continue;
    const label = labelById.get(id) ?? id;
    lines.push(
      rendered.includes("\n")
        ? `**${label}**\n${rendered}`
        : `- ${label}: ${rendered}`,
    );
  }
  return lines.join("\n");
}
