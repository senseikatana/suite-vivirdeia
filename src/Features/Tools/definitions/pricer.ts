/**
 * pricer — hipótesis de pricing con bandas de precio y supuestos explícitos.
 *
 * Produce una estrategia de precios estructurada con justificación de cada banda,
 * supuestos visibles y análisis de sensibilidad. NO hace revenue claims ni
 * proyecciones de ingresos garantizados: todo son hipótesis de trabajo basadas
 * en el contexto proporcionado.
 *
 * Tipo: analítica/generativa. Usa `completeJson` con un system prompt de
 * economista de producto y normaliza la salida.
 */
import type { Tool, ToolContext, ToolResult } from "@workers/lib/types";
import { assemblePrompt, type PromptSection } from "@workers/lib/prompt";
import { bool, num, reqStr, str } from "../Domain/Answers";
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

type PricingModel =
  | "freemium"
  | "suscripción plana"
  | "por uso"
  | "por asiento"
  | "escalonado"
  | "one-time"
  | "híbrido";

type Currency = "EUR" | "USD" | "MXN" | "COP" | "ARS" | "BRL";

interface PriceBand {
  tier: string; // "Free", "Pro", "Business", etc.
  price: string; // "0 €/mes", "29 $/mes", "Desde 99 €/mes"
  priceNumeric: number; // valor numérico en la moneda elegida (0 si gratuito)
  currency: Currency;
  billingCycle: string; // "mensual", "anual", "único pago", "por uso"
  targetSegment: string; // a quién va dirigido este tier
  includes: string[]; // qué incluye (límites, features clave)
  limit?: string; // límite principal del tier (usuarios, proyectos, tokens…)
  conversionGoal: string; // qué debe hacer este tier para el negocio
}

interface PricingAssumption {
  assumption: string; // supuesto base
  source: string; // origen o referencia del supuesto (benchmarks, sector, etc.)
  confidence: "alta" | "media" | "baja";
}

interface SensitivityScenario {
  scenario: string; // "precio 20% más alto", "freemium eliminado", etc.
  effect: string; // efecto esperado en conversión y posicionamiento
}

interface PricingReport {
  model: PricingModel; // modelo de pricing recomendado
  rationale: string; // por qué este modelo para este producto
  bands: PriceBand[]; // bandas de precio propuestas
  assumptions: PricingAssumption[]; // supuestos explícitos detrás de las decisiones
  anchoring: string; // explicación de la estrategia de anclaje
  sensitivity: SensitivityScenario[]; // escenarios alternativos
  risks: string[]; // riesgos de la estrategia propuesta
  quickTests: string[]; // experimentos que el equipo puede lanzar pronto
  disclaimer: string; // aviso de que son hipótesis, no garantías de revenue
  score: number; // coherencia y madurez de la estrategia (0–100)
}

// ---------------------------------------------------------------------------
// System prompt
// ---------------------------------------------------------------------------

const SYSTEM_PROMPT = `Eres un economista de producto senior especializado en estrategias de pricing \
para productos digitales (SaaS, apps, marketplaces). Tu trabajo es producir hipótesis de pricing \
fundamentadas, con bandas de precio concretas, supuestos explícitos y análisis de sensibilidad. \
NO haces proyecciones de revenue ni garantías: todo son hipótesis verificables.

Devuelve ÚNICAMENTE un objeto JSON con esta forma exacta:
{
  "model": "freemium" | "suscripción plana" | "por uso" | "por asiento" | "escalonado" | "one-time" | "híbrido",
  "rationale": string,            // por qué este modelo para este producto (3-5 frases)
  "bands": [
    {
      "tier": string,             // nombre del tier
      "price": string,            // precio legible ("29 €/mes", "Gratis", "Desde 99 €/mes")
      "priceNumeric": number,     // valor numérico base (0 si gratuito)
      "currency": "EUR" | "USD" | "MXN" | "COP" | "ARS" | "BRL",
      "billingCycle": string,     // "mensual" | "anual" | "único pago" | "por uso"
      "targetSegment": string,    // a quién va este tier
      "includes": string[],       // qué incluye (máx. 6 ítems)
      "limit": string,            // límite principal del tier (cadena vacía si no aplica)
      "conversionGoal": string    // qué debe lograr este tier para el negocio
    }
  ],
  "assumptions": [
    {
      "assumption": string,
      "source": string,           // benchmarks, sector, estudio propio, etc.
      "confidence": "alta" | "media" | "baja"
    }
  ],
  "anchoring": string,            // estrategia de anclaje y por qué funciona para este producto
  "sensitivity": [
    { "scenario": string, "effect": string }
  ],
  "risks": string[],              // riesgos reales de la estrategia (máx. 5)
  "quickTests": string[],         // experimentos a/b o price tests (máx. 4)
  "disclaimer": string,           // aviso explícito: hipótesis de trabajo, no garantías
  "score": number                 // coherencia y madurez de la estrategia (0-100)
}

Reglas:
- Los precios deben ser coherentes con el mercado (benchmarks del sector indicado).
- Los supuestos son la parte más importante: si falta información, deja "confidence": "baja" y explica qué dato falta.
- El modelo freemium o escalonado siempre incluye un tier de entrada con límites claros.
- "conversionGoal" debe indicar el comportamiento de negocio esperado (e.g., "convertir a Pro", "señalar valor del plan Business").
- El disclaimer debe ser claro: estas son hipótesis de pricing, no proyecciones de revenue garantizadas.
- Responde en español (excepto los valores del campo "model" y "currency"). Sin markdown, sin bloques de código: solo JSON.`;

// ---------------------------------------------------------------------------
// Normalización
// ---------------------------------------------------------------------------

const PRICING_MODELS: PricingModel[] = [
  "freemium",
  "suscripción plana",
  "por uso",
  "por asiento",
  "escalonado",
  "one-time",
  "híbrido",
];
const CURRENCIES: Currency[] = ["EUR", "USD", "MXN", "COP", "ARS", "BRL"];
const CONFIDENCES = ["alta", "media", "baja"] as const;

function normalizeBand(raw: unknown): PriceBand {
  const r = asRecord(raw);
  const currency = asString(r.currency).toUpperCase() as Currency;
  return {
    tier: asString(r.tier, "Sin nombre"),
    price: asString(r.price, "—"),
    priceNumeric: asNumber(r.priceNumeric, 0),
    currency: CURRENCIES.includes(currency) ? currency : "EUR",
    billingCycle: asString(r.billingCycle, "mensual"),
    targetSegment: asString(r.targetSegment),
    includes: asStringList(r.includes),
    limit: asString(r.limit) || undefined,
    conversionGoal: asString(r.conversionGoal),
  };
}

function normalizeAssumption(raw: unknown): PricingAssumption {
  const r = asRecord(raw);
  const conf = asString(
    r.confidence,
  ).toLowerCase() as (typeof CONFIDENCES)[number];
  return {
    assumption: asString(r.assumption),
    source: asString(r.source),
    confidence: CONFIDENCES.includes(conf) ? conf : "media",
  };
}

function normalizeSensitivity(raw: unknown): SensitivityScenario {
  const r = asRecord(raw);
  return {
    scenario: asString(r.scenario),
    effect: asString(r.effect),
  };
}

function normalize(raw: unknown): PricingReport {
  const r = asRecord(raw);
  const model = asString(r.model) as PricingModel;
  return {
    model: PRICING_MODELS.includes(model) ? model : "escalonado",
    rationale: asString(r.rationale),
    bands: asArray(r.bands).map(normalizeBand),
    assumptions: asArray(r.assumptions).map(normalizeAssumption),
    anchoring: asString(r.anchoring),
    sensitivity: asArray(r.sensitivity).map(normalizeSensitivity),
    risks: asStringList(r.risks),
    quickTests: asStringList(r.quickTests),
    disclaimer: asString(
      r.disclaimer,
      "Estas bandas de precio son hipótesis de trabajo. No constituyen proyecciones de ingresos ni garantías de mercado.",
    ),
    score: clampScore(r.score),
  };
}

// ---------------------------------------------------------------------------
// Secciones del prompt ensamblado
// ---------------------------------------------------------------------------

const SECTIONS: PromptSection[] = [
  { key: "descripcion", title: "DESCRIPCIÓN DEL PRODUCTO" },
  { key: "sector", title: "SECTOR Y MERCADO" },
  { key: "audiencia", title: "SEGMENTOS DE CLIENTES" },
  { key: "competidores", title: "COMPETIDORES Y SUS PRECIOS" },
  { key: "valor_diferencial", title: "VALOR DIFERENCIAL" },
  { key: "costes", title: "ESTRUCTURA DE COSTES (si se conoce)" },
];

// ---------------------------------------------------------------------------
// Definición de la herramienta
// ---------------------------------------------------------------------------

export const tool: Tool = {
  slug: "pricer",
  title: "Pricer",
  description:
    "Genera una estrategia de pricing con bandas de precio, supuestos explícitos y análisis de sensibilidad. Hipótesis de trabajo: no incluye proyecciones de revenue garantizadas.",
  category: "estrategia",
  icon: "💰",
  output: "json",
  questions: [
    {
      type: "textarea",
      id: "descripcion",
      label: "Describe tu producto",
      placeholder:
        "Plataforma SaaS que permite a agencias de marketing gestionar campañas de varios clientes desde un único panel. Integra con Google Ads y Meta Ads sin código…",
      description: "Qué hace, para quién, cuál es el valor central.",
      required: true,
      minLength: 20,
    },
    {
      type: "single",
      id: "sector",
      label: "Sector y mercado objetivo",
      required: true,
      options: [
        {
          value: "SaaS B2B horizontal",
          label: "SaaS B2B horizontal",
          hint: "Válido para cualquier empresa",
        },
        {
          value: "SaaS B2B vertical",
          label: "SaaS B2B vertical",
          hint: "Nicho específico (legal, salud…)",
        },
        { value: "SaaS B2C", label: "SaaS B2C", hint: "Usuario final" },
        { value: "Marketplace", label: "Marketplace" },
        { value: "Producto digital (curso/ebook)", label: "Producto digital" },
        { value: "E-commerce", label: "E-commerce" },
        { value: "Agencia / servicios", label: "Agencia / servicios" },
        { value: "App móvil", label: "App móvil" },
      ],
    },
    {
      type: "multi",
      id: "audiencia",
      label: "Segmentos de clientes objetivo",
      description: "Selecciona los que vas a atacar en la v1.",
      required: true,
      options: [
        {
          value: "Freelancers / solopreneurs",
          label: "Freelancers / solopreneurs",
        },
        { value: "Pymes (1-50 empleados)", label: "Pymes (1-50 empleados)" },
        {
          value: "Medianas empresas (50-500)",
          label: "Medianas empresas (50-500)",
        },
        {
          value: "Grandes cuentas / enterprise",
          label: "Grandes cuentas / enterprise",
        },
        { value: "Consumidores B2C", label: "Consumidores B2C" },
        { value: "Agencias y consultoras", label: "Agencias y consultoras" },
        { value: "Desarrolladores", label: "Desarrolladores" },
      ],
    },
    {
      type: "single",
      id: "modelo_preferido",
      label: "¿Tienes preferencia por algún modelo de pricing?",
      options: [
        {
          value: "freemium",
          label: "Freemium",
          hint: "Gratis + tiers de pago",
        },
        {
          value: "suscripción plana",
          label: "Suscripción plana",
          hint: "Un precio fijo por período",
        },
        {
          value: "escalonado",
          label: "Escalonado (tiered)",
          hint: "Varios planes con más features",
        },
        {
          value: "por asiento",
          label: "Por asiento / usuario",
          hint: "Pagan por miembro del equipo",
        },
        {
          value: "por uso",
          label: "Por uso (usage-based)",
          hint: "Pagan por consumo real",
        },
        { value: "one-time", label: "Pago único", hint: "Sin suscripción" },
        { value: "híbrido", label: "Híbrido", hint: "Base + uso" },
        {
          value: "sin preferencia",
          label: "Sin preferencia (recomiéndame)",
          hint: "El modelo decide",
        },
      ],
    },
    {
      type: "single",
      id: "moneda",
      label: "Moneda principal",
      required: true,
      options: [
        { value: "EUR", label: "Euro (€)" },
        { value: "USD", label: "Dólar (US$)" },
        { value: "MXN", label: "Peso mexicano (MX$)" },
        { value: "COP", label: "Peso colombiano (COP$)" },
        { value: "ARS", label: "Peso argentino (AR$)" },
        { value: "BRL", label: "Real brasileño (R$)" },
      ],
    },
    {
      type: "text",
      id: "competidores",
      label: "Competidores directos y sus precios (aproximados)",
      placeholder:
        "Asana: desde 10 $/usuario/mes. Monday: desde 8 $/usuario/mes. Notion: freemium + 8 $/usuario",
      description:
        "Ayuda a calibrar el posicionamiento. Si no los conoces, ponlo.",
    },
    {
      type: "textarea",
      id: "valor_diferencial",
      label: "¿Qué hace tu producto mejor o diferente a los competidores?",
      placeholder:
        "Integración sin código con 50+ herramientas, soporte en español 24/7, configuración en < 5 minutos vs. semanas con la competencia…",
      required: true,
    },
    {
      type: "textarea",
      id: "costes",
      label: "Estructura de costes aproximada (opcional)",
      placeholder:
        "Coste de servidor: ~200 $/mes para 1.000 usuarios. API de IA: ~0,01 $ por llamada. Soporte: 1 persona a tiempo parcial…",
      description:
        "Ayuda a verificar que los precios cubren costes. Si no lo sabes, déjalo vacío.",
    },
    {
      type: "number",
      id: "num_tiers",
      label: "¿Cuántos tiers (planes) quieres proponer?",
      min: 1,
      max: 5,
      step: 1,
      unit: "planes",
    },
    {
      type: "boolean",
      id: "incluir_free",
      label: "¿Quieres incluir un tier gratuito (free o freemium)?",
    },
    {
      type: "boolean",
      id: "descuento_anual",
      label: "¿Ofrecerás descuento por pago anual?",
    },
  ],

  async run(ctx: ToolContext): Promise<ToolResult> {
    const a = ctx.answers;

    reqStr(a, "descripcion");
    reqStr(a, "valor_diferencial");

    const numTiers = Math.max(1, Math.min(5, num(a, "num_tiers", 3)));
    const incluirFree = bool(a, "incluir_free");
    const descuentoAnual = bool(a, "descuento_anual");
    const moneda = str(a, "moneda", "EUR");
    const modeloPref = str(a, "modelo_preferido", "sin preferencia");

    // Contexto ensamblado con las respuestas del Wizard
    const contexto = assemblePrompt(
      { answers: a },
      {
        tool,
        questions: tool.questions,
        sections: SECTIONS,
        technical: false,
        intro:
          "Analiza el brief de producto y genera una estrategia de pricing fundamentada. \
Prioriza supuestos explícitos y análisis de sensibilidad sobre exactitud numérica. \
Entrega JSON exacto sin explicaciones.",
      },
    );

    const userPrompt = [
      contexto,
      `Genera exactamente ${numTiers} tier(s).`,
      incluirFree
        ? "Incluye un tier gratuito con límites claros."
        : "No incluyas tier gratuito.",
      descuentoAnual
        ? "Contempla descuento por pago anual (típicamente 15-20%)."
        : "",
      `Moneda principal: ${moneda}.`,
      modeloPref !== "sin preferencia"
        ? `El usuario prefiere el modelo: "${modeloPref}". Úsalo a menos que sea claramente inadecuado para el producto.`
        : "Recomienda el modelo de pricing más adecuado para este producto y justifícalo.",
      "Recuerda: el disclaimer debe dejar claro que son hipótesis de pricing, no proyecciones de revenue.",
    ]
      .filter(Boolean)
      .join("\n");

    const raw = await ctx.ai.completeJson<PricingReport>(
      [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
      {
        expectedShape:
          "{ model, rationale, bands[], assumptions[], anchoring, sensitivity[], risks[], quickTests[], disclaimer, score }",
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
