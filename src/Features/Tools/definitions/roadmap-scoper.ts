/**
 * roadmap-scoper — convierte una idea (aunque sea breve) en un brief técnico.
 *
 * Tipo: generación de prompt + guía. Ensambla un prompt denso que el usuario
 * pega en Lovable/Cursor/Bolt, y además usa la IA para producir sugerencias,
 * preguntas de afinado y riesgos. Si hay una URL de referencia, la lee para
 * dar contexto de rediseño. Si la IA falla, el prompt sigue siendo útil.
 */
import type {
  Tool,
  ToolAnswers,
  ToolContext,
  ToolResult,
} from "@workers/lib/types";
import { assemblePrompt, type PromptSection } from "@workers/lib/prompt";
import {
  fetchSiteContext,
  normalizeHttpUrl,
  siteContextToPrompt,
  type SiteContext,
} from "@/Features/Assistant";
import { list, num, reqStr, str } from "../Domain/Answers";
import { toolMeta } from "../Domain/Result";

const SECTIONS: PromptSection[] = [
  { key: "idea", title: "IDEA" },
  { key: "referencia", title: "WEB/APP EXISTENTE (referencia para rediseño)" },
  {
    key: "contexto_proyecto",
    title: "CONTEXTO DEL PROYECTO (AGENTS.md / README.md)",
  },
  { key: "tipo", title: "TIPO DE PRODUCTO" },
  { key: "problema", title: "PROBLEMA QUE RESUELVE" },
  { key: "must_have", title: "MUST-HAVE (v1 imprescindible)" },
  { key: "fuera_alcance", title: "FUERA DE ALCANCE (NO construir en v1)" },
  { key: "sector", title: "SECTOR" },
  { key: "usuarios", title: "USUARIOS Y ROLES" },
  { key: "roles_permisos", title: "PERMISOS POR ROL" },
  { key: "integraciones", title: "INTEGRACIONES" },
  { key: "datos", title: "MODELO DE DATOS" },
  { key: "flujo", title: "FLUJO PRINCIPAL (camino feliz)" },
  { key: "diseno", title: "DISEÑO / UX" },
  { key: "metricas", title: "MÉTRICAS DE ÉXITO" },
];

interface Guidance {
  suggestions: string[];
  questions: string[];
  risks: string[];
}

/** Sugerencias locales cuando la IA no está disponible: nunca dejar vacío. */
function fallbackGuidance(answers: ToolAnswers): Guidance {
  const suggestions: string[] = [];
  const questions: string[] = [];
  const risks: string[] = [];

  if (!str(answers, "tipo")) {
    suggestions.push(
      "Define el tipo de producto (SaaS, marketplace, herramienta interna…) antes de pedir código.",
    );
  }
  if (!str(answers, "problema")) {
    suggestions.push(
      "Escribe el problema en una frase: quién sufre qué y cuánto le cuesta hoy.",
    );
  }
  if (!list(answers, "must_have").length) {
    suggestions.push(
      "Limita la v1 a 3-5 funciones; empieza por auth y el CRUD del recurso central.",
    );
  }
  if (!str(answers, "datos")) {
    suggestions.push(
      "Deriva las 3-5 entidades principales y sus relaciones antes de modelar roles.",
    );
  }
  suggestions.push(
    "Define un único flujo principal (camino feliz) y recorta todo lo que no lo alimente.",
  );

  questions.push(
    "¿Quién es el usuario principal y cuál es la primera acción de valor?",
    "¿Qué función puedes dejar fuera de la v1 sin perder la propuesta?",
    "¿Qué integración externa es imprescindible desde el día uno?",
  );
  risks.push(
    "Alcance difuso: si no se recorta, la v1 se diluye.",
    "Permisos por rol sin definir: fuente habitual de fugas de datos.",
  );

  return { suggestions, questions, risks };
}

function normalizeGuidance(value: unknown): Guidance | null {
  if (!value || typeof value !== "object") return null;
  const obj = value as Record<string, unknown>;
  const read = (key: string): string[] =>
    Array.isArray(obj[key])
      ? (obj[key] as unknown[])
          .filter((v): v is string => typeof v === "string")
          .map((v) => v.trim())
          .filter(Boolean)
          .slice(0, 6)
      : [];

  const guidance = {
    suggestions: read("suggestions"),
    questions: read("questions"),
    risks: read("risks"),
  };
  return guidance.suggestions.length || guidance.questions.length
    ? guidance
    : null;
}

async function generateGuidance(
  ctx: ToolContext,
  site: SiteContext | undefined,
): Promise<Guidance> {
  const answers = Object.fromEntries(
    Object.entries(ctx.answers).filter(([, v]) => {
      if (v === undefined || v === null || v === "") return false;
      return !(Array.isArray(v) && v.length === 0);
    }),
  );

  const reference = site?.ok
    ? `Referencia existente: ${site.finalUrl ?? site.url} — ${site.title ?? ""}. Encabezados: ${site.headings
        .slice(0, 8)
        .map((h) => h.text)
        .join(" · ")}`
    : "";

  const system = [
    "Eres un estratega de producto senior. Trabajas con información incompleta y debes guiar al usuario con supuestos razonables.",
    "Devuelve SOLO un objeto JSON con esta forma exacta:",
    '{ "suggestions": string[], "questions": string[], "risks": string[] }',
    "Reglas: suggestions = 4-6 acciones concretas para la v1; questions = 2-4 preguntas clave (con una opción sugerida entre paréntesis); risks = 2-4 riesgos reales. Español, frases cortas, sin relleno.",
  ].join("\n");

  const user = [
    `IDEA: ${str(ctx.answers, "idea")}`,
    reference,
    `RESPUESTAS: ${JSON.stringify(answers)}`,
  ]
    .filter(Boolean)
    .join("\n");

  const parsed = await ctx.ai.completeJson<Guidance>(
    [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    {
      expectedShape:
        '{ "suggestions": string[], "questions": string[], "risks": string[] }',
      maxRetries: 1,
      temperature: 0.4,
      maxTokens: 700,
      signal: ctx.signal,
    },
  );

  return normalizeGuidance(parsed) ?? fallbackGuidance(ctx.answers);
}

export const tool: Tool = {
  slug: "roadmap-scoper",
  title: "Roadmap Scoper",
  description:
    "Con pocos datos, propone supuestos, sugiere el alcance v1 y genera el brief técnico. Si pegas la URL de una web existente, la lee para guiar el rediseño.",
  category: "estrategia",
  icon: "🗺️",
  output: "text",
  questions: [
    {
      type: "textarea",
      id: "idea",
      label: "¿Qué quieres construir o rediseñar?",
      description:
        "Una frase basta. Si es una web que ya existe, pega su URL en el campo siguiente.",
      placeholder: "Rediseñar la web de mi agencia para que convierta mejor…",
      required: true,
      minLength: 10,
    },
    {
      type: "text",
      id: "referencia",
      label: "URL de la app/web existente (opcional)",
      description:
        "Si la pegas, se lee su estructura real: título, encabezados, navegación y contenido.",
      placeholder: "https://mi-web-actual.com",
    },
    {
      type: "single",
      id: "tipo",
      label: "Tipo de producto (opcional)",
      description: "Si lo dejas vacío, el asistente propondrá el más adecuado.",
      options: [
        {
          value: "SaaS B2B",
          label: "SaaS B2B",
          hint: "Empresas pagan por licencia",
        },
        { value: "SaaS B2C", label: "SaaS B2C", hint: "Consumidor final" },
        {
          value: "marketplace",
          label: "Marketplace",
          hint: "Oferta y demanda",
        },
        {
          value: "herramienta interna",
          label: "Herramienta interna",
          hint: "Uso propio del equipo",
        },
        { value: "app móvil", label: "App móvil" },
        { value: "API / servicio", label: "API / servicio" },
      ],
    },
    {
      type: "text",
      id: "problema",
      label: "¿Qué problema resuelve? (opcional)",
      description: "El dolor actual, sin adjetivos de marketing.",
    },
    {
      type: "multi",
      id: "must_have",
      label: "Funciones imprescindibles para la v1 (opcional)",
      description: "Si lo dejas vacío, se propone un MUST-HAVE mínimo.",
      options: [
        { value: "Registro y login", label: "Registro y login" },
        { value: "Roles y permisos", label: "Roles y permisos" },
        { value: "Panel de administración", label: "Panel de administración" },
        { value: "CRUD principal", label: "CRUD del recurso central" },
        { value: "Pagos / suscripciones", label: "Pagos / suscripciones" },
        { value: "Notificaciones email", label: "Notificaciones email" },
        { value: "Subida de archivos", label: "Subida de archivos" },
        { value: "Búsqueda y filtros", label: "Búsqueda y filtros" },
        { value: "Exportación CSV/PDF", label: "Exportación CSV/PDF" },
        { value: "Integración con IA", label: "Integración con IA" },
        { value: "Webhooks / API pública", label: "Webhooks / API pública" },
        { value: "Multi-idioma", label: "Multi-idioma" },
      ],
    },
    {
      type: "multi",
      id: "fuera_alcance",
      label: "Fuera de alcance para la v1 (opcional)",
      description: "Explícitalo: evita que el generador invente features.",
      options: [
        { value: "App móvil nativa", label: "App móvil nativa" },
        { value: "Integraciones avanzadas", label: "Integraciones avanzadas" },
        { value: "Analítica avanzada", label: "Analítica avanzada" },
        { value: "Multi-región", label: "Multi-región" },
        { value: "SSO empresarial", label: "SSO empresarial" },
        { value: "Facturación por uso", label: "Facturación por uso" },
      ],
    },
    {
      type: "single",
      id: "sector",
      label: "Sector principal (opcional)",
      options: [
        { value: "Agencias / freelancers", label: "Agencias / freelancers" },
        { value: "E-commerce", label: "E-commerce" },
        { value: "Educación", label: "Educación" },
        { value: "Salud", label: "Salud" },
        { value: "Inmobiliario", label: "Inmobiliario" },
        { value: "Finanzas", label: "Finanzas" },
        { value: "Industria / logística", label: "Industria / logística" },
        { value: "Otro", label: "Otro" },
      ],
    },
    {
      type: "text",
      id: "usuarios",
      label: "Usuarios y roles principales (opcional)",
      placeholder: "Owner, admin, miembro invitado, cliente final…",
    },
    {
      type: "textarea",
      id: "roles_permisos",
      label: "Permisos por rol (opcional)",
      description: "Qué puede y qué NO puede hacer cada rol.",
      placeholder:
        "Owner: todo. Admin: gestiona miembros sin facturación. Miembro: solo sus datos.",
    },
    {
      type: "multi",
      id: "integraciones",
      label: "Integraciones necesarias (opcional)",
      options: [
        { value: "Stripe", label: "Stripe (pagos)" },
        { value: "Resend / email", label: "Resend / email" },
        { value: "OpenAI / Groq", label: "LLM (OpenAI/Groq)" },
        { value: "Google OAuth", label: "Google OAuth" },
        { value: "Slack", label: "Slack" },
        { value: "Zapier / Make", label: "Zapier / Make" },
        { value: "S3 / R2", label: "Almacenamiento (S3/R2)" },
        { value: "Ninguna", label: "Ninguna" },
      ],
    },
    {
      type: "textarea",
      id: "datos",
      label: "Entidades de datos principales (opcional)",
      description: "Nombres de tablas y relaciones clave.",
      placeholder: "workspaces, members, subscriptions, invoices…",
    },
    {
      type: "textarea",
      id: "flujo",
      label: "Flujo principal (opcional)",
      description:
        "Los pasos desde que el usuario entra hasta que consigue valor.",
      placeholder:
        "Login → crea workspace → invita equipo → conecta Stripe → ve dashboard.",
    },
    {
      type: "single",
      id: "diseno",
      label: "Dirección visual (opcional)",
      options: [
        {
          value: "Minimalista",
          label: "Minimalista",
          hint: "Mucho blanco, jerarquía clara",
        },
        {
          value: "Corporativa",
          label: "Corporativa",
          hint: "Sobria, confiable",
        },
        {
          value: "Dashboard denso",
          label: "Dashboard denso",
          hint: "Muchos datos en pantalla",
        },
        {
          value: "Editorial",
          label: "Editorial",
          hint: "Tipografía protagonista",
        },
        { value: "Dark-first", label: "Dark-first" },
      ],
    },
    {
      type: "multi",
      id: "metricas",
      label: "Métricas de éxito (opcional)",
      options: [
        { value: "Activación", label: "Tasa de activación" },
        { value: "Retención", label: "Retención a 30 días" },
        { value: "Conversión a pago", label: "Conversión a pago" },
        { value: "MRR", label: "MRR" },
        { value: "Tiempo a valor", label: "Tiempo hasta el primer valor" },
        { value: "Churn", label: "Churn" },
      ],
    },
    {
      type: "number",
      id: "semanas_v1",
      label: "Plazo objetivo para la v1 (opcional)",
      unit: "semanas",
      min: 1,
      max: 52,
    },
  ],

  async run(ctx: ToolContext): Promise<ToolResult> {
    const answers = ctx.answers;
    const idea = reqStr(answers, "idea");

    // 1) Referencia existente: si es una URL válida, se lee.
    let site: SiteContext | undefined;
    const referencia = str(answers, "referencia");
    if (referencia) {
      try {
        normalizeHttpUrl(referencia);
        site = await fetchSiteContext(referencia);
      } catch {
        site = undefined;
      }
    }

    // 2) Supuestos guiados para los campos que el usuario haya dejado vacíos.
    const overrides: Record<string, string> = {};

    if (site?.ok) {
      overrides["referencia"] = [
        siteContextToPrompt(site),
        "",
        "Tarea: rediseña a partir de esta estructura real. Conserva la arquitectura de información que funcione, elimina ruido, prioriza conversión y accesibilidad, y explica los cambios clave.",
      ].join("\n");
    } else if (referencia) {
      overrides["referencia"] =
        `Referencia aportada: ${referencia}\nNo se pudo leer automáticamente: pide al usuario una captura o el contenido, y no inventes secciones.`;
    }

    if (ctx.projectContext) {
      overrides["contexto_proyecto"] = ctx.projectContext;
    }

    if (!str(answers, "tipo")) {
      overrides["tipo"] =
        "No especificado: propón el tipo de producto más razonable para la idea y justifícalo en una línea.";
    }
    if (!str(answers, "problema")) {
      overrides["problema"] =
        "No especificado: infiere el problema principal a partir de la idea y declara el supuesto.";
    }
    if (!list(answers, "must_have").length) {
      overrides["must_have"] =
        "No especificado: propón un MUST-HAVE mínimo (máx. 5) coherente; incluye auth, el CRUD del recurso central y los permisos por rol si aplican.";
    }
    if (!str(answers, "sector")) {
      overrides["sector"] =
        "No especificado: infiere el sector y el usuario objetivo; declara el supuesto.";
    }
    if (!str(answers, "usuarios")) {
      overrides["usuarios"] =
        "No especificado: propón los roles mínimos (p. ej. owner/admin/miembro) y declara la matriz de permisos.";
    }
    if (!str(answers, "datos")) {
      overrides["datos"] =
        "No especificado: deriva las entidades mínimas y sus relaciones a partir del MUST-HAVE.";
    }
    if (!str(answers, "flujo")) {
      overrides["flujo"] =
        "No especificado: describe el camino feliz más corto hasta el primer valor.";
    }
    if (!str(answers, "diseno")) {
      overrides["diseno"] =
        "No especificado: propón una dirección visual coherente y declara el supuesto.";
    }

    // Los permisos por rol son lo que más falla en apps generadas.
    if (!overrides["roles_permisos"]) {
      overrides["roles_permisos"] =
        str(answers, "roles_permisos") ||
        "No especificado: deriva permisos por rol a partir de los usuarios descritos y declara la matriz rol×acción.";
    }

    const semanas = num(answers, "semanas_v1", 0);
    if (semanas > 0) {
      overrides["plazo"] =
        `${semanas} semanas para la v1. Si el alcance no cabe, recorta features del MUST-HAVE, nunca seguridad ni RLS.`;
    }

    const prompt = assemblePrompt(
      { answers },
      {
        tool,
        questions: tool.questions,
        sections: SECTIONS,
        overrides,
        intro:
          `Actúa como un arquitecto de software senior y tech lead. La idea del usuario es: "${idea}". ` +
          "A partir de ella, produce un plan de implementación ejecutable y, cuando se pida código, entrégalo COMPLETO y funcional, listo para producción. " +
          "Trabaja con información incompleta: usa los supuestos indicados en cada sección, declara cualquier supuesto adicional y no inventes datos. " +
          "Si hay una web/app existente de referencia, el objetivo es rediseñarla: conserva lo que funciona y explica los cambios. " +
          "Respeta el alcance: no añadas features fuera del MUST-HAVE ni del alcance declarado. Entrega código real (no pseudocódigo) y evita explicaciones largas.",
      },
    );

    // 3) Sugerencias guiadas. Best-effort: si la IA falla, se usan locales.
    let guidance: Guidance;
    try {
      guidance = await generateGuidance(ctx, site);
    } catch (err) {
      console.warn(
        "[roadmap-scoper] guía IA no disponible, usando fallback",
        err,
      );
      guidance = fallbackGuidance(answers);
    }

    return {
      slug: tool.slug,
      ok: true,
      prompt,
      data: {
        mustHave: list(answers, "must_have"),
        fueraAlcance: list(answers, "fuera_alcance"),
        suggestions: guidance.suggestions,
        questions: guidance.questions,
        risks: guidance.risks,
        reference: site?.ok
          ? {
              url: site.finalUrl ?? site.url,
              title: site.title ?? null,
              headings: site.headings.slice(0, 10).map((h) => h.text),
            }
          : null,
      },
      meta: toolMeta(ctx),
    };
  },
};
