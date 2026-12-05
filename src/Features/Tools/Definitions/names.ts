/**
 * names — generador de propuestas de nombre para productos digitales.
 *
 * Produce listas de nombres candidatos con análisis de memorabilidad,
 * pronunciabilidad y posibles conflictos semánticos. NO verifica disponibilidad
 * de dominio ni registros de marca: las propuestas son hipótesis de trabajo,
 * no certezas legales.
 *
 * Tipo: generativa con JSON estructurado. Usa `completeJson` y normaliza la
 * salida para que el frontend siempre reciba el shape esperado.
 */
import type { Tool, ToolContext, ToolResult } from "@workers/lib/types";
import { assemblePrompt, type PromptSection } from "@workers/lib/prompt";
import { list, num, reqStr } from "../Domain/Answers";
import {
  asArray,
  asNumber,
  asRecord,
  asString,
  asStringList,
  clampScore,
} from "../Adapters/AiOutput";
import { toolMeta } from "../Domain/Result";

// ---------------------------------------------------------------------------
// Tipos internos del informe
// ---------------------------------------------------------------------------

/** Métricas de un nombre candidato (escala 1–5). */
interface NameMetrics {
  memorability: number; // ¿Es fácil de recordar?
  pronounceability: number; // ¿Se pronuncia sin ambigüedad?
  uniqueness: number; // ¿Suena diferente a los referentes del sector?
  domainFriendly: number; // ¿Es probable que haya variantes de dominio libres?
}

interface NameCandidate {
  name: string;
  type: string; // "inventado", "descriptivo", "acrónimo", "metáfora", etc.
  reasoning: string; // por qué encaja con el brief
  metrics: NameMetrics;
  score: number; // promedio ponderado 0–100
  risks: string[]; // posibles conflictos semánticos, connotaciones negativas, etc.
  domains: string[]; // variantes de dominio sugeridas (hipótesis, no verificadas)
  tagline: string; // frase de posicionamiento de ejemplo
}

interface NamesReport {
  brief: string; // resumen del brief que procesó el modelo
  candidates: NameCandidate[];
  eliminated: string[]; // nombres descartados internamente con razón corta
  namingStrategy: string; // enfoque adoptado y por qué
  disclaimer: string; // aviso de que no se verifican marcas ni dominios
}

// ---------------------------------------------------------------------------
// System prompt
// ---------------------------------------------------------------------------

const SYSTEM_PROMPT = `Eres un estratega de naming senior especializado en productos digitales (SaaS, apps, plataformas). \
Tu trabajo es generar nombres originales, memorables y adecuados al sector, \
no copies ni variaciones triviales de nombres ya famosos.

Devuelve ÚNICAMENTE un objeto JSON con esta forma exacta:
{
  "brief": string,              // resumen en 1-2 frases del brief que procesaste
  "candidates": [
    {
      "name": string,
      "type": string,           // "inventado" | "descriptivo" | "acrónimo" | "metáfora" | "compuesto" | "sigla" | "otro"
      "reasoning": string,      // por qué encaja (3-5 frases)
      "metrics": {
        "memorability": number,       // 1-5
        "pronounceability": number,   // 1-5
        "uniqueness": number,         // 1-5
        "domainFriendly": number      // 1-5 (estimación, no verificación real)
      },
      "score": number,          // 0-100, promedio ponderado de las métricas
      "risks": string[],        // posibles connotaciones negativas, conflictos de pronunciación, etc.
      "domains": string[],      // p. ej. ["vela.app", "usevela.com"] — hipótesis, no verificadas
      "tagline": string         // frase de posicionamiento de ejemplo
    }
  ],
  "eliminated": string[],       // nombres que consideraste y descartaste, con razón corta
  "namingStrategy": string,     // enfoque adoptado y por qué
  "disclaimer": string          // aviso explícito de que las propuestas no garantizan disponibilidad de marca o dominio
}

Reglas:
- Genera exactamente el número de candidatos solicitado (campo "cantidad").
- Los nombres deben ser distintos entre sí en tipo y sonoridad.
- El campo "risks" es obligatorio aunque esté vacío: incluye al menos un análisis de connotación.
- "domainFriendly" es una estimación de probabilidad basada en longitud y originalidad, NO una verificación real.
- El disclaimer debe ser claro: estas son propuestas de trabajo sin garantía legal ni de disponibilidad de dominio.
- Responde en español (reasoning, risks, namingStrategy, disclaimer). Sin markdown, sin bloques de código: solo JSON.`;

// ---------------------------------------------------------------------------
// Normalización
// ---------------------------------------------------------------------------

function normalizeMetrics(raw: unknown): NameMetrics {
  const r = asRecord(raw);
  const clamp15 = (v: unknown) =>
    Math.max(1, Math.min(5, Math.round(asNumber(v, 3))));
  return {
    memorability: clamp15(r.memorability),
    pronounceability: clamp15(r.pronounceability),
    uniqueness: clamp15(r.uniqueness),
    domainFriendly: clamp15(r.domainFriendly),
  };
}

function normalizeCandidate(raw: unknown): NameCandidate {
  const r = asRecord(raw);
  return {
    name: asString(r.name, "Sin nombre"),
    type: asString(r.type, "otro"),
    reasoning: asString(r.reasoning),
    metrics: normalizeMetrics(r.metrics),
    score: clampScore(r.score),
    risks: asStringList(r.risks),
    domains: asStringList(r.domains),
    tagline: asString(r.tagline),
  };
}

function normalize(raw: unknown): NamesReport {
  const r = asRecord(raw);
  return {
    brief: asString(r.brief),
    candidates: asArray(r.candidates).map(normalizeCandidate),
    eliminated: asStringList(r.eliminated),
    namingStrategy: asString(r.namingStrategy),
    disclaimer: asString(
      r.disclaimer,
      "Las propuestas son hipótesis de trabajo. No garantizan disponibilidad de dominio ni ausencia de conflictos de marca registrada.",
    ),
  };
}

// ---------------------------------------------------------------------------
// Secciones del prompt ensamblado
// ---------------------------------------------------------------------------

const SECTIONS: PromptSection[] = [
  { key: "descripcion", title: "DESCRIPCIÓN DEL PRODUCTO" },
  { key: "sector", title: "SECTOR Y AUDIENCIA" },
  { key: "personalidad", title: "PERSONALIDAD DE MARCA" },
  { key: "competidores", title: "COMPETIDORES DE REFERENCIA" },
  { key: "evitar", title: "EVITAR (estilos o palabras)" },
  { key: "idiomas", title: "IDIOMAS OBJETIVO" },
];

// ---------------------------------------------------------------------------
// Definición de la herramienta
// ---------------------------------------------------------------------------

export const tool: Tool = {
  slug: "names",
  title: "Generador de Nombres",
  description:
    "Propone nombres originales para tu producto con análisis de memorabilidad, tipo y posibles riesgos semánticos. Las propuestas son hipótesis: no verifican marca ni dominio.",
  category: "estrategia",
  icon: "✏️",
  output: "json",
  questions: [
    {
      type: "textarea",
      id: "descripcion",
      label: "¿Qué hace tu producto y para quién?",
      placeholder:
        "Una plataforma que permite a agencias de marketing gestionar campañas de varios clientes desde un único panel…",
      description:
        "Sé concreto: qué problema resuelve, quién lo usa, cuál es el diferencial.",
      required: true,
      minLength: 20,
    },
    {
      type: "single",
      id: "sector",
      label: "Sector principal",
      required: true,
      options: [
        { value: "SaaS / tecnología", label: "SaaS / tecnología" },
        { value: "Salud y bienestar", label: "Salud y bienestar" },
        { value: "Educación / edtech", label: "Educación / edtech" },
        { value: "Finanzas / fintech", label: "Finanzas / fintech" },
        { value: "E-commerce", label: "E-commerce" },
        { value: "Agencias y creativos", label: "Agencias y creativos" },
        { value: "Legal / compliance", label: "Legal / compliance" },
        { value: "Industria / logística", label: "Industria / logística" },
        { value: "Entretenimiento", label: "Entretenimiento" },
        { value: "Otro", label: "Otro" },
      ],
    },
    {
      type: "single",
      id: "personalidad",
      label: "Personalidad que debe transmitir el nombre",
      required: true,
      options: [
        {
          value: "Confiable y serio",
          label: "Confiable y serio",
          hint: "Corporativo, estable",
        },
        {
          value: "Moderno e innovador",
          label: "Moderno e innovador",
          hint: "Startup, dinámico",
        },
        {
          value: "Cercano y humano",
          label: "Cercano y humano",
          hint: "Amigable, cálido",
        },
        {
          value: "Técnico y preciso",
          label: "Técnico y preciso",
          hint: "Para desarrolladores",
        },
        {
          value: "Premium y exclusivo",
          label: "Premium y exclusivo",
          hint: "Lujo, sofisticación",
        },
        {
          value: "Juguetón y energético",
          label: "Juguetón y energético",
          hint: "Joven, divertido",
        },
        { value: "Atemporal y clásico", label: "Atemporal y clásico" },
      ],
    },
    {
      type: "multi",
      id: "estilos",
      label: "Estilos de nombre que te interesan",
      description: "Puedes seleccionar varios para que el modelo mezcle.",
      options: [
        {
          value: "Inventado (neologismo)",
          label: "Inventado (neologismo)",
          hint: "Zoom, Slack, Figma",
        },
        {
          value: "Metáfora / concepto",
          label: "Metáfora / concepto",
          hint: "Notion, Linear, Arc",
        },
        {
          value: "Descriptivo directo",
          label: "Descriptivo directo",
          hint: "GitHub, Mailchimp",
        },
        { value: "Acrónimo", label: "Acrónimo", hint: "IBM, Jira" },
        {
          value: "Nombre + sufijo tech",
          label: "Nombre + sufijo tech",
          hint: "-ly, -ify, -io, -ai",
        },
        {
          value: "Una sola palabra corta",
          label: "Una sola palabra corta",
          hint: "Máx. 6 letras",
        },
        { value: "Compuesto", label: "Compuesto", hint: "Dropbox, Firebase" },
      ],
    },
    {
      type: "text",
      id: "competidores",
      label: "Competidores o referentes del sector",
      placeholder: "Asana, Monday, ClickUp",
      description: "Para evitar nombres demasiado similares.",
    },
    {
      type: "text",
      id: "evitar",
      label: "¿Qué quieres evitar? (palabras, estilos, connotaciones)",
      placeholder:
        "Nada relacionado con 'cloud', sin anglicismos forzados, nada de sufijo -hub",
    },
    {
      type: "multi",
      id: "idiomas",
      label: "Idiomas en los que el nombre debe funcionar bien",
      options: [
        { value: "Español", label: "Español" },
        { value: "Inglés", label: "Inglés" },
        { value: "Portugués", label: "Portugués" },
        { value: "Francés", label: "Francés" },
        { value: "Alemán", label: "Alemán" },
      ],
    },
    {
      type: "number",
      id: "cantidad",
      label: "¿Cuántos nombres quieres recibir?",
      min: 3,
      max: 10,
      step: 1,
      unit: "nombres",
    },
  ],

  async run(ctx: ToolContext): Promise<ToolResult> {
    const a = ctx.answers;

    reqStr(a, "descripcion");

    // Número de candidatos solicitados (3 por defecto si no se especifica)
    const cantidad = Math.max(3, Math.min(10, num(a, "cantidad", 5)));

    const estilos = list(a, "estilos");
    const idiomas = list(a, "idiomas");

    // Construye el contexto ensamblado con las respuestas del Wizard
    const contexto = assemblePrompt(
      { answers: a },
      {
        tool,
        questions: tool.questions,
        sections: SECTIONS,
        technical: false,
        intro:
          "Analiza el brief y genera nombres originales para el producto. \
Prioriza la diferenciación respecto a los competidores mencionados. \
Entrega JSON exacto sin explicaciones.",
      },
    );

    const userPrompt = [
      contexto,
      `Genera exactamente ${cantidad} candidatos.`,
      estilos.length ? `Estilos preferidos: ${estilos.join(", ")}.` : "",
      idiomas.length
        ? `El nombre debe funcionar en: ${idiomas.join(", ")}.`
        : "",
      "Recuerda: el disclaimer debe dejar claro que estas son propuestas de trabajo sin verificación de marca ni dominio.",
    ]
      .filter(Boolean)
      .join("\n");

    const raw = await ctx.ai.completeJson<NamesReport>(
      [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
      {
        expectedShape:
          "{ brief, candidates[{ name, type, reasoning, metrics, score, risks[], domains[], tagline }], eliminated[], namingStrategy, disclaimer }",
        maxRetries: 1,
      },
    );

    const data = normalize(raw);

    // Puntuación global: media de los scores de los candidatos (si los hay)
    const avgScore =
      data.candidates.length > 0
        ? Math.round(
            data.candidates.reduce((acc, c) => acc + c.score, 0) /
              data.candidates.length,
          )
        : 0;

    return {
      slug: tool.slug,
      ok: true,
      data,
      score: avgScore,
      meta: toolMeta(ctx),
    };
  },
};
