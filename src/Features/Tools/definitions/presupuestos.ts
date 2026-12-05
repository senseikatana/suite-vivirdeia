/**
 * presupuestos — genera un borrador estructurado de presupuesto/propuesta.
 * No inventa tarifas ni compromisos: separa datos confirmados de supuestos.
 */
import type { Tool, ToolContext, ToolResult } from "@workers/lib/types";
import { assemblePrompt, type PromptSection } from "@workers/lib/prompt";
import { list, num, reqStr, str } from "../Domain/Answers";
import { toolMeta } from "../Domain/Result";

const SECTIONS: PromptSection[] = [
  { key: "cliente", title: "CLIENTE Y CONTEXTO" },
  { key: "objetivo", title: "OBJETIVO Y RESULTADO ESPERADO" },
  { key: "alcance", title: "ALCANCE INCLUIDO" },
  { key: "exclusiones", title: "EXCLUSIONES" },
  { key: "entregables", title: "ENTREGABLES Y CRITERIOS DE ACEPTACIÓN" },
  { key: "fases", title: "FASES, DEPENDENCIAS Y PLAZOS" },
  { key: "equipo", title: "EQUIPO Y RESPONSABILIDADES" },
  { key: "costes", title: "COSTES Y SUPUESTOS" },
  { key: "condiciones", title: "CONDICIONES COMERCIALES" },
  { key: "riesgos", title: "RIESGOS Y DECISIONES PENDIENTES" },
];

export const tool: Tool = {
  slug: "presupuestos",
  title: "Generador de presupuestos",
  description:
    "Convierte el alcance de un proyecto en un borrador de propuesta claro, desglosado y con supuestos visibles.",
  category: "ventas",
  icon: "🧾",
  output: "text",
  questions: [
    {
      type: "text",
      id: "cliente",
      label: "Cliente o tipo de cliente",
      placeholder:
        "Nombre interno o sector; evita datos personales innecesarios.",
      required: true,
    },
    {
      type: "textarea",
      id: "objetivo",
      label: "¿Qué quiere conseguir el cliente?",
      required: true,
    },
    {
      type: "textarea",
      id: "alcance",
      label: "Trabajo incluido",
      description: "Lista tareas y límites concretos.",
      required: true,
    },
    {
      type: "textarea",
      id: "exclusiones",
      label: "Qué queda fuera del alcance",
      placeholder:
        "Mantenimiento, licencias, contenido, integraciones no descritas…",
    },
    {
      type: "textarea",
      id: "entregables",
      label: "Entregables y cómo se aceptan",
      required: true,
    },
    {
      type: "textarea",
      id: "fases",
      label: "Fases, hitos y dependencias",
      placeholder: "Indica también qué necesita aportar el cliente.",
    },
    {
      type: "text",
      id: "equipo",
      label: "Equipo y tarifa(s) de referencia",
      placeholder: "Diseño: 60 €/h, desarrollo: 75 €/h…",
    },
    {
      type: "multi",
      id: "modelo_precio",
      label: "Modelo de presupuesto",
      required: true,
      options: [
        { value: "fixed", label: "Precio fijo por alcance" },
        { value: "time_materials", label: "Tiempo y materiales" },
        { value: "retainer", label: "Retainer mensual" },
        { value: "hibrido", label: "Híbrido por fases" },
      ],
    },
    {
      type: "number",
      id: "horas_estimadas",
      label: "Horas estimadas (si conocidas)",
      min: 0,
      unit: "h",
    },
    {
      type: "number",
      id: "presupuesto_objetivo",
      label: "Presupuesto objetivo o tope (si existe)",
      min: 0,
      unit: "€",
    },
    {
      type: "single",
      id: "moneda",
      label: "Moneda",
      options: [
        { value: "EUR", label: "EUR (€)" },
        { value: "USD", label: "USD ($)" },
        { value: "GBP", label: "GBP (£)" },
        { value: "otra", label: "Otra" },
      ],
    },
    {
      type: "text",
      id: "plazo",
      label: "Plazo deseado",
      placeholder: "Fecha o duración; marca dependencias.",
    },
    {
      type: "textarea",
      id: "condiciones",
      label: "Condiciones de pago, revisiones y validez",
      placeholder: "Anticipo, hitos, número de rondas, validez de la oferta…",
    },
    {
      type: "textarea",
      id: "riesgos",
      label: "Incertidumbres o riesgos conocidos",
    },
  ],
  async run(ctx: ToolContext): Promise<ToolResult> {
    const a = ctx.answers;
    reqStr(a, "cliente");
    reqStr(a, "objetivo");
    reqStr(a, "alcance");
    reqStr(a, "entregables");

    const hours = num(a, "horas_estimadas", 0);
    const target = num(a, "presupuesto_objetivo", 0);
    const extras: Record<string, string> = {};
    if (hours > 0)
      extras["estimacion_horas"] =
        `${hours} h (dato proporcionado; no recalcular como hecho)`;
    if (target > 0)
      extras["presupuesto_objetivo"] =
        `${target} ${str(a, "moneda", "EUR")} (tope/objetivo indicado; señala cualquier brecha)`;
    extras["regla_precio"] =
      `Modelo elegido: ${list(a, "modelo_precio").join(", ") || "por definir"}. Moneda: ${str(a, "moneda", "EUR")}. No inventes tarifas, impuestos, garantías ni compromisos.`;

    const prompt = assemblePrompt(
      { answers: { ...a, ...extras } },
      {
        tool,
        questions: tool.questions,
        sections: SECTIONS,
        technical: false,
        intro:
          "Redacta un borrador de presupuesto/propuesta profesional, verificable y fácil de revisar. Reglas: no inventes cifras, tarifas, impuestos, garantías ni condiciones ausentes; marca cada hueco como `[POR CONFIRMAR]`. Separa con claridad alcance incluido, exclusiones, entregables con criterios de aceptación medibles, fases y dependencias, supuestos y condiciones comerciales. Incluye una tabla por fase (concepto, esfuerzo/coste solo si hay datos, entregable, dependencia), un calendario condicionado y criterios de aceptación. Si el presupuesto objetivo no cuadra con el alcance, señala la brecha explícitamente. No añadas asesoramiento legal ni fiscal.",
      },
    );
    return { slug: tool.slug, ok: true, prompt, meta: toolMeta(ctx) };
  },
};
