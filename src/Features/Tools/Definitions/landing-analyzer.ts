/**
 * landing-analyzer — auditoría de copy y estructura de landing pages.
 *
 * El usuario pega el texto de su landing (copy de secciones, CTAs, headlines)
 * y la herramienta devuelve hallazgos priorizados, score de efectividad y
 * recomendaciones accionables por sección. No hace scraping ni accede a URLs.
 *
 * Tipo: analítica/scoring. Usa `completeJson` con un system prompt de
 * conversion copywriting y normaliza la salida.
 */
import type { Tool, ToolContext, ToolResult } from "@workers/lib/types";
import { reqStr, str, list, bool } from "../Domain/Answers";
import {
  asArray,
  asRecord,
  asString,
  asStringList,
  clampScore,
} from "../Adapters/AiOutput";
import { toolMeta } from "../Domain/Result";

// ---------------------------------------------------------------------------
// Tipos internos del informe
// ---------------------------------------------------------------------------

type Severity = "crítico" | "alto" | "medio" | "bajo";
type Section =
  | "hero"
  | "propuesta-de-valor"
  | "beneficios"
  | "social-proof"
  | "cta"
  | "precios"
  | "faq"
  | "footer"
  | "general";

interface Finding {
  section: Section;
  severity: Severity;
  issue: string; // qué está mal o falta
  impact: string; // efecto probable en conversión
  fix: string; // acción concreta y verificable
  example?: string; // reescritura de ejemplo (opcional)
}

interface SectionScore {
  section: Section;
  score: number; // 0–100
  comment: string; // observación de 1-2 frases
}

interface LandingReport {
  score: number; // puntuación global 0–100
  verdict: string; // máx. 10 palabras
  summary: string; // 3-4 frases ejecutivas
  findings: Finding[]; // hallazgos ordenados por severidad
  sectionScores: SectionScore[];
  quickWins: string[]; // mejoras < 1 hora con mayor impacto en conversión
  rewrite: {
    // sugerencias de reescritura de los elementos más críticos
    headline?: string;
    subheadline?: string;
    cta?: string;
  };
}

// ---------------------------------------------------------------------------
// Constantes de validación
// ---------------------------------------------------------------------------

const SEVERITIES: Severity[] = ["crítico", "alto", "medio", "bajo"];
const SECTIONS: Section[] = [
  "hero",
  "propuesta-de-valor",
  "beneficios",
  "social-proof",
  "cta",
  "precios",
  "faq",
  "footer",
  "general",
];

// ---------------------------------------------------------------------------
// System prompt
// ---------------------------------------------------------------------------

const SYSTEM_PROMPT = `Eres un experto en conversion copywriting y diseño de landing pages con 10+ años \
auditando páginas de SaaS, productos digitales y e-commerce. \
Tu enfoque es científico: identifica problemas de clarity, specificity, trust y urgency, \
y propone fixes medibles y concretos.

Devuelve ÚNICAMENTE un objeto JSON con esta forma exacta:
{
  "score": number,                   // 0-100 efectividad global (100 = óptima)
  "verdict": string,                 // máx. 10 palabras, sin adjetivos vacíos
  "summary": string,                 // 3-4 frases ejecutivas: qué funciona, qué no, foco principal
  "findings": [
    {
      "section": "hero" | "propuesta-de-valor" | "beneficios" | "social-proof" | "cta" | "precios" | "faq" | "footer" | "general",
      "severity": "crítico" | "alto" | "medio" | "bajo",
      "issue": string,               // qué está mal o falta, en concreto
      "impact": string,              // efecto probable en conversión
      "fix": string,                 // acción concreta y verificable
      "example": string              // reescritura de ejemplo (opcional, cadena vacía si no aplica)
    }
  ],
  "sectionScores": [
    { "section": string, "score": number, "comment": string }
  ],
  "quickWins": string[],             // máx. 5, mejoras < 1 hora con mayor impacto
  "rewrite": {
    "headline": string,              // propuesta de headline mejorado (cadena vacía si el actual es sólido)
    "subheadline": string,           // propuesta de subheadline
    "cta": string                    // propuesta de CTA principal
  }
}

Reglas de análisis:
- Evalúa: claridad del valor en los primeros 5 segundos, especificidad de beneficios (evitar vagüedades),
  prueba social concreta (números, nombres, logos), fricción en CTAs, coherencia del mensaje a lo largo de la página.
- Un "crítico" = obstaculiza directamente la conversión. Un "bajo" = mejora marginal.
- El score es coherente con los findings: si hay críticos sin resolver, el score no supera 55.
- "quickWins" son los 3-5 cambios de mayor impacto que se pueden aplicar en < 1 hora.
- "rewrite" solo propone alternativas si el elemento actual tiene problemas; si es sólido, deja la cadena vacía.
- Responde en español. Sin markdown, sin bloques de código: solo JSON.`;

// ---------------------------------------------------------------------------
// Normalización de la salida del modelo
// ---------------------------------------------------------------------------

function normalizeFinding(raw: unknown): Finding {
  const r = asRecord(raw);
  const sev = asString(r.severity).toLowerCase() as Severity;
  const sec = asString(r.section).toLowerCase() as Section;
  return {
    section: SECTIONS.includes(sec) ? sec : "general",
    severity: SEVERITIES.includes(sev) ? sev : "medio",
    issue: asString(r.issue, "Problema no especificado"),
    impact: asString(r.impact),
    fix: asString(r.fix),
    example: asString(r.example) || undefined,
  };
}

function normalizeSectionScore(raw: unknown): SectionScore {
  const r = asRecord(raw);
  const sec = asString(r.section).toLowerCase() as Section;
  return {
    section: SECTIONS.includes(sec) ? sec : "general",
    score: clampScore(r.score),
    comment: asString(r.comment),
  };
}

function normalize(raw: unknown): LandingReport {
  const r = asRecord(raw);

  const rewriteRaw = asRecord(r.rewrite);

  return {
    score: clampScore(r.score),
    verdict: asString(r.verdict, "Sin veredicto"),
    summary: asString(r.summary),
    findings: asArray(r.findings).map(normalizeFinding),
    sectionScores: asArray(r.sectionScores).map(normalizeSectionScore),
    quickWins: asStringList(r.quickWins),
    rewrite: {
      headline: asString(rewriteRaw.headline) || undefined,
      subheadline: asString(rewriteRaw.subheadline) || undefined,
      cta: asString(rewriteRaw.cta) || undefined,
    },
  };
}

// ---------------------------------------------------------------------------
// Definición de la herramienta
// ---------------------------------------------------------------------------

export const tool: Tool = {
  slug: "landing-analyzer",
  title: "Landing Analyzer",
  description:
    "Audita el copy y la estructura de tu landing page. Devuelve hallazgos priorizados, score de efectividad y reescrituras concretas para aumentar conversión.",
  category: "marketing",
  icon: "📊",
  output: "json",
  questions: [
    {
      type: "textarea",
      id: "copy_landing",
      label: "Pega el texto de tu landing page",
      description:
        "Copia el contenido de cada sección (hero, beneficios, testimonios, precios, CTA…). Cuanto más completo, más preciso el análisis.",
      placeholder:
        "Hero: 'Gestiona tus proyectos sin estrés'\nSubheadline: 'La herramienta que necesitas para…'\nCTA: 'Empieza gratis'\n\nBeneficios:\n- Ahorra tiempo\n- Colabora con tu equipo…",
      required: true,
      minLength: 50,
    },
    {
      type: "single",
      id: "tipo_producto",
      label: "¿Qué tipo de producto estás vendiendo?",
      required: true,
      options: [
        { value: "SaaS con plan freemium", label: "SaaS con plan freemium" },
        { value: "SaaS solo de pago", label: "SaaS solo de pago" },
        {
          value: "Producto digital (curso, template, ebook)",
          label: "Producto digital",
        },
        {
          value: "E-commerce (producto físico)",
          label: "E-commerce (producto físico)",
        },
        { value: "Servicio / agencia", label: "Servicio / agencia" },
        { value: "App móvil", label: "App móvil" },
        { value: "Marketplace", label: "Marketplace" },
        { value: "Otro", label: "Otro" },
      ],
    },
    {
      type: "single",
      id: "audiencia",
      label: "Audiencia principal del producto",
      required: true,
      options: [
        {
          value: "Fundadores / emprendedores",
          label: "Fundadores / emprendedores",
        },
        {
          value: "Pymes y negocios locales",
          label: "Pymes y negocios locales",
        },
        {
          value: "Desarrolladores y técnicos",
          label: "Desarrolladores y técnicos",
        },
        { value: "Marketers y growth", label: "Marketers y growth" },
        { value: "Diseñadores y creativos", label: "Diseñadores y creativos" },
        { value: "Directivos y managers", label: "Directivos y managers" },
        { value: "Consumidor final (B2C)", label: "Consumidor final (B2C)" },
        { value: "Equipo de ventas", label: "Equipo de ventas" },
      ],
    },
    {
      type: "single",
      id: "objetivo_cta",
      label: "Objetivo principal del CTA de la landing",
      required: true,
      options: [
        { value: "Registro / sign-up", label: "Registro / sign-up" },
        { value: "Compra directa", label: "Compra directa" },
        { value: "Demo o llamada", label: "Demo o llamada" },
        { value: "Descarga (ebook, app)", label: "Descarga" },
        {
          value: "Captación de email (lead)",
          label: "Captación de email (lead)",
        },
        { value: "Lista de espera", label: "Lista de espera / waitlist" },
      ],
    },
    {
      type: "multi",
      id: "secciones_presentes",
      label: "Secciones que tiene actualmente la landing",
      description: "Marca solo las que existen, aunque estén incompletas.",
      options: [
        { value: "hero", label: "Hero (headline + CTA)" },
        { value: "propuesta-de-valor", label: "Propuesta de valor / pitch" },
        { value: "beneficios", label: "Beneficios o features" },
        {
          value: "social-proof",
          label: "Social proof (testimonios, logos, casos)",
        },
        { value: "precios", label: "Precios" },
        { value: "faq", label: "FAQ" },
        { value: "footer", label: "Footer con CTA secundario" },
      ],
    },
    {
      type: "text",
      id: "competidores",
      label: "¿Con qué alternativas te comparan los usuarios?",
      placeholder: "Notion, Asana, Excel…",
      description: "Ayuda a evaluar la diferenciación del copy.",
    },
    {
      type: "boolean",
      id: "tiene_precios",
      label: "¿La landing muestra precios?",
    },
    {
      type: "boolean",
      id: "tiene_social_proof",
      label: "¿Tiene testimonios, casos de éxito o logos de clientes?",
    },
    {
      type: "textarea",
      id: "contexto_extra",
      label:
        "Contexto adicional (propuesta de valor diferencial, objeciones frecuentes…)",
      placeholder:
        "Nuestro diferencial es que integramos con 50+ herramientas sin código. La objeción más común es el precio frente a la competencia…",
    },
  ],

  async run(ctx: ToolContext): Promise<ToolResult> {
    const a = ctx.answers;

    // El copy de la landing es el insumo principal
    reqStr(a, "copy_landing");

    const tienePrecios = bool(a, "tiene_precios");
    const tieneSocialProof = bool(a, "tiene_social_proof");
    const seccionesPresentes = list(a, "secciones_presentes");
    const competidores = str(a, "competidores");
    const contextoExtra = str(a, "contexto_extra");

    // Construye el mensaje de usuario estructurado para el modelo
    const userPrompt = [
      `TIPO DE PRODUCTO: ${str(a, "tipo_producto", "no especificado")}`,
      `AUDIENCIA: ${str(a, "audiencia", "no especificada")}`,
      `OBJETIVO DEL CTA: ${str(a, "objetivo_cta", "no especificado")}`,
      `SECCIONES PRESENTES: ${seccionesPresentes.length ? seccionesPresentes.join(", ") : "no especificadas"}`,
      `MUESTRA PRECIOS: ${tienePrecios ? "sí" : "no"}`,
      `TIENE SOCIAL PROOF: ${tieneSocialProof ? "sí" : "no"}`,
      competidores ? `COMPETIDORES / ALTERNATIVAS: ${competidores}` : "",
      contextoExtra ? `CONTEXTO ADICIONAL: ${contextoExtra}` : "",
      "",
      "── COPY DE LA LANDING (analiza esto) ──",
      str(a, "copy_landing"),
    ]
      .filter(Boolean)
      .join("\n");

    const raw = await ctx.ai.completeJson<LandingReport>(
      [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
      {
        expectedShape:
          "{ score, verdict, summary, findings[], sectionScores[], quickWins[], rewrite{ headline, subheadline, cta } }",
        maxRetries: 1,
      },
    );

    const data = normalize(raw);

    return {
      slug: tool.slug,
      ok: true,
      data,
      score: data.score,
      meta: toolMeta(ctx),
    };
  },
};
