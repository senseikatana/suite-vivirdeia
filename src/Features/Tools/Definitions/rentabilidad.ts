/**
 * rentabilidad — modelo de unit economics con cálculos deterministas + lectura experta.
 * Los números calculados no dependen del modelo; la IA solo interpreta riesgos.
 */
import type { Tool, ToolContext, ToolResult } from "@workers/lib/types";
import {
  asRecord,
  asString,
  asStringList,
  clampScore,
} from "../Adapters/AiOutput";
import { num, reqStr, str } from "../Domain/Answers";
import { toolMeta } from "../Domain/Result";

interface UnitEconomics {
  revenuePerUnit: number;
  variableCostPerUnit: number;
  contributionPerUnit: number;
  contributionMarginPct: number;
  monthlyFixedCosts: number;
  breakEvenUnits: number | null;
  targetProfitUnits: number | null;
  targetMonthlyProfit: number;
  score: number;
  verdict: string;
  risks: string[];
  actions: string[];
  assumptionsToValidate: string[];
}

const SYSTEM_PROMPT = `Eres un analista de unit economics para pymes y SaaS. Recibes cálculos DETERMINISTAS ya hechos (margen de contribución, punto de equilibrio y unidades para el objetivo). Tu trabajo es interpretarlos críticamente, no recalcularlos ni sustituir las cifras.

SALIDA
Devuelve SOLO un objeto JSON válido con estas claves exactas y nada más (sin markdown):
{
  "score": number,               // 0-100: solidez del modelo según datos y riesgos declarados
  "verdict": string,             // máx 10 palabras
  "risks": string[],             // riesgos económicos concretos derivados de las cifras
  "actions": string[],           // acciones priorizadas y medibles
  "assumptionsToValidate": string[] // supuestos y costes omitidos que deben verificarse
}

REGLAS
- No cambies las cifras proporcionadas ni inventes benchmarks, tasas o mercados.
- No presentes estimaciones como hechos ni garantices rentabilidad.
- Declara incertidumbre y dependencias; si faltan costes importantes (CAC, impuestos, devoluciones, soporte), señálalos explícitamente.
- El score refleja la calidad de los datos y la exposición al riesgo, no el atractivo del negocio.
- No des asesoramiento fiscal, contable, legal ni de inversión.
- Responde en español. Solo JSON.`;

function normalize(
  raw: unknown,
): Pick<
  UnitEconomics,
  "score" | "verdict" | "risks" | "actions" | "assumptionsToValidate"
> {
  const r = asRecord(raw);
  return {
    score: clampScore(r.score),
    verdict: asString(r.verdict, "Revisar supuestos"),
    risks: asStringList(r.risks),
    actions: asStringList(r.actions),
    assumptionsToValidate: asStringList(r.assumptionsToValidate),
  };
}

export const tool: Tool = {
  slug: "rentabilidad",
  title: "Unit Economics",
  description:
    "Calcula margen de contribución y punto de equilibrio con tus cifras, y obtiene riesgos y próximos pasos explícitos.",
  category: "finanzas",
  icon: "📊",
  output: "json",
  questions: [
    {
      type: "single",
      id: "modelo",
      label: "Modelo económico",
      required: true,
      options: [
        {
          value: "SaaS mensual",
          label: "SaaS mensual",
          hint: "Unidad = cliente/mes",
        },
        {
          value: "SaaS anual",
          label: "SaaS anual",
          hint: "Unidad = cliente/año; normalizamos a mes",
        },
        {
          value: "servicio",
          label: "Servicio / proyecto",
          hint: "Unidad = proyecto",
        },
        { value: "ecommerce", label: "E-commerce", hint: "Unidad = pedido" },
        { value: "otro", label: "Otro" },
      ],
    },
    {
      type: "text",
      id: "unidad",
      label: "¿Qué representa una unidad?",
      placeholder: "cliente activo, pedido, proyecto…",
      required: true,
    },
    {
      type: "number",
      id: "precio",
      label: "Ingreso por unidad",
      unit: "€",
      min: 0,
      required: true,
    },
    {
      type: "number",
      id: "coste_variable",
      label: "Coste variable por unidad",
      unit: "€",
      min: 0,
      required: true,
      description: "Costes que aumentan al vender una unidad más.",
    },
    {
      type: "number",
      id: "costes_fijos",
      label: "Costes fijos del periodo",
      unit: "€/mes",
      min: 0,
      required: true,
    },
    {
      type: "number",
      id: "beneficio_objetivo",
      label: "Beneficio mensual objetivo",
      unit: "€/mes",
      min: 0,
    },
    {
      type: "textarea",
      id: "costes_omitidos",
      label: "Costes que no están incluidos",
      placeholder: "Impuestos, devoluciones, soporte, CAC, impagos…",
    },
    {
      type: "text",
      id: "periodo",
      label: "Periodo de referencia",
      placeholder: "Mes, año, trimestre…",
      required: true,
    },
  ],
  async run(ctx: ToolContext): Promise<ToolResult> {
    const a = ctx.answers;
    const unit = reqStr(a, "unidad");
    const model = str(a, "modelo", "no especificado");
    const period = reqStr(a, "periodo");
    const price = num(a, "precio", 0);
    const variable = num(a, "coste_variable", 0);
    const fixed = num(a, "costes_fijos", 0);
    const targetProfit = num(a, "beneficio_objetivo", 0);
    if (price <= 0)
      throw new Error("El ingreso por unidad debe ser mayor que cero.");
    if (variable < 0 || fixed < 0 || targetProfit < 0)
      throw new Error("Los costes y el objetivo no pueden ser negativos.");

    const contribution = price - variable;
    const marginPct = (contribution / price) * 100;
    const breakEvenUnits =
      contribution > 0 ? Math.ceil(fixed / contribution) : null;
    const targetUnits =
      contribution > 0
        ? Math.ceil((fixed + targetProfit) / contribution)
        : null;

    const context = [
      `Modelo: ${model}. Unidad: ${unit}. Periodo de costes fijos: ${period}.`,
      `Ingreso por unidad: ${price.toFixed(2)} €. Coste variable: ${variable.toFixed(2)} €.`,
      `Coste fijo: ${fixed.toFixed(2)} €. Margen de contribución calculado: ${contribution.toFixed(2)} € (${marginPct.toFixed(1)}%).`,
      `Punto de equilibrio: ${breakEvenUnits === null ? "no alcanzable con margen actual" : `${breakEvenUnits} unidades`}.`,
      `Unidades para el objetivo: ${targetUnits === null ? "no alcanzable con margen actual" : `${targetUnits}`}; beneficio objetivo=${targetProfit.toFixed(2)} €.`,
      `Costes omitidos declarados: ${str(a, "costes_omitidos", "ninguno indicado")}.`,
    ].join("\n");

    const raw = await ctx.ai.completeJson<ReturnType<typeof normalize>>(
      [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: context },
      ],
      {
        expectedShape:
          "{ score, verdict, risks[], actions[], assumptionsToValidate[] }",
      },
    );
    const interpretation = normalize(raw);
    const data: UnitEconomics = {
      revenuePerUnit: price,
      variableCostPerUnit: variable,
      contributionPerUnit: round2(contribution),
      contributionMarginPct: round2(marginPct),
      monthlyFixedCosts: fixed,
      breakEvenUnits,
      targetProfitUnits: targetUnits,
      targetMonthlyProfit: targetProfit,
      ...interpretation,
    };
    return {
      slug: tool.slug,
      ok: true,
      data,
      score: data.score,
      meta: toolMeta(ctx),
    };
  },
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
