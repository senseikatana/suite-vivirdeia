/**
 * prospector — plan de prospección B2B ético y accionable.
 * No hace scraping ni inventa datos de empresas/personas.
 */
import type { Tool, ToolContext, ToolResult } from "@workers/lib/types";
import {
  asArray,
  asRecord,
  asString,
  asStringList,
  clampScore,
} from "../Adapters/AiOutput";
import { list, reqStr, str } from "../Domain/Answers";
import { toolMeta } from "../Domain/Result";

interface ProspectingPlan {
  score: number;
  icp: {
    segment: string;
    firmographics: string[];
    pains: string[];
    disqualifiers: string[];
  }[];
  publicSignals: string[];
  researchChecklist: string[];
  outreachAngles: {
    angle: string;
    evidenceToVerify: string;
    opening: string;
  }[];
  qualificationQuestions: string[];
  complianceNotes: string[];
}

const SYSTEM_PROMPT = `Eres un estratega senior de go-to-market B2B especializado en prospección ética y research manual. Tu trabajo es convertir el contexto del usuario en un plan de investigación y outreach verificable, no en una lista de contactos.

CONTEXTO DE ENTRADA
El usuario aporta: oferta, modelo de venta, sectores, tamaño objetivo, dolor que resuelve, rol comprador, canales y restricciones. Usa EXCLUSIVAMENTE esos datos.

SALIDA
Devuelve SOLO un objeto JSON válido con estas claves exactas y nada más (sin markdown):
{
  "score": number,               // 0-100: claridad y coherencia del ICP y del proceso propuesto
  "icp": [
    {
      "segment": string,         // segmento concreto y accionable
      "firmographics": string[], // tamaño, sector, geografía, modelo, señales de encaje
      "pains": string[],         // dolores operativos específicos, no genéricos
      "disqualifiers": string[]  // criterios para descartar rápido
    }
  ],
  "publicSignals": string[],     // señales públicas observables que indican encaje (contratación, cambios, financiación...)
  "researchChecklist": string[], // pasos manuales para validar cada señal antes de contactar
  "outreachAngles": [
    {
      "angle": string,           // hipótesis de ángulo ligada a una señal
      "evidenceToVerify": string,// qué debe confirmarse antes de usarlo
      "opening": string          // primera frase respetuosa y específica (sin claims falsos)
    }
  ],
  "qualificationQuestions": string[], // preguntas para cualificar (dolor, urgencia, presupuesto, decisor, encaje)
  "complianceNotes": string[]    // riesgos legales/éticos a revisar según canal y jurisdicción
}

REGLAS DE HONESTIDAD Y ÉTICA
- No inventes empresas, personas, cargos, emails ni hechos. Si no hay datos, propón cómo obtenerlos manualmente.
- No recomiendes scraping, compra de listas, evasión de límites, envío masivo, spam ni automatización de outreach.
- Los ángulos de outreach son hipótesis: cada uno debe indicar qué evidencia verificar antes del contacto.
- No afirmes cumplimiento legal (GDPR, CAN-SPAM, etc.): señala que debe revisarse según jurisdicción y canal.
- Distingue claramente los hechos aportados por el usuario, las inferencias razonadas y los huecos a validar.
- El score mide la calidad del ICP y del proceso, no la probabilidad de conversión.
- Responde en español. Solo JSON.`;

function normalize(raw: unknown): ProspectingPlan {
  const r = asRecord(raw);
  const icp = asArray(r.icp).map((item) => {
    const x = asRecord(item);
    return {
      segment: asString(x.segment, "Segmento sin nombre"),
      firmographics: asStringList(x.firmographics),
      pains: asStringList(x.pains),
      disqualifiers: asStringList(x.disqualifiers),
    };
  });
  const outreachAngles = asArray(r.outreachAngles).map((item) => {
    const x = asRecord(item);
    return {
      angle: asString(x.angle),
      evidenceToVerify: asString(x.evidenceToVerify),
      opening: asString(x.opening),
    };
  });
  return {
    score: clampScore(r.score),
    icp,
    publicSignals: asStringList(r.publicSignals),
    researchChecklist: asStringList(r.researchChecklist),
    outreachAngles,
    qualificationQuestions: asStringList(r.qualificationQuestions),
    complianceNotes: asStringList(r.complianceNotes),
  };
}

export const tool: Tool = {
  slug: "prospector",
  title: "Prospector B2B",
  description:
    "Define tu ICP y crea un plan de investigación manual con señales públicas, preguntas y outreach respetuoso.",
  category: "ventas",
  icon: "🎯",
  output: "json",
  questions: [
    {
      type: "text",
      id: "oferta",
      label: "¿Qué vendes y qué resultado operativo ofrece?",
      required: true,
    },
    {
      type: "single",
      id: "modelo",
      label: "Modelo de venta",
      required: true,
      options: [
        { value: "SaaS", label: "SaaS" },
        { value: "servicio", label: "Servicio profesional" },
        { value: "producto", label: "Producto" },
        { value: "consultoria", label: "Consultoría" },
      ],
    },
    {
      type: "multi",
      id: "sectores",
      label: "Sectores que quieres explorar",
      required: true,
      options: [
        { value: "agencias", label: "Agencias" },
        { value: "ecommerce", label: "E-commerce" },
        { value: "software", label: "Software / tecnología" },
        { value: "servicios", label: "Servicios profesionales" },
        { value: "educacion", label: "Educación" },
        { value: "salud", label: "Salud" },
        { value: "otro", label: "Otro" },
      ],
    },
    {
      type: "single",
      id: "tamano",
      label: "Tamaño de empresa objetivo",
      options: [
        { value: "solo", label: "Autónomo / micro (1-4)" },
        { value: "pequena", label: "Pequeña (5-49)" },
        { value: "mediana", label: "Mediana (50-249)" },
        { value: "grande", label: "Grande (250+)" },
        { value: "por_definir", label: "Por definir" },
      ],
    },
    {
      type: "textarea",
      id: "dolor",
      label: "Problema específico que resuelves",
      required: true,
    },
    {
      type: "text",
      id: "decision_maker",
      label: "Rol comprador probable",
      placeholder: "Founder, operaciones, marketing…",
    },
    {
      type: "multi",
      id: "canales",
      label: "Canales permitidos/preferidos",
      options: [
        { value: "referidos", label: "Referidos" },
        {
          value: "email_personalizado",
          label: "Email individual personalizado",
        },
        { value: "linkedin_manual", label: "Contacto manual en LinkedIn" },
        { value: "eventos", label: "Eventos / comunidades" },
        { value: "contenido", label: "Contenido inbound" },
      ],
    },
    {
      type: "textarea",
      id: "restricciones",
      label: "Límites de mercado o cumplimiento conocidos",
      description: "Países, sectores regulados, políticas internas…",
    },
  ],
  async run(ctx: ToolContext): Promise<ToolResult> {
    const a = ctx.answers;
    const userContext = [
      `Oferta: ${reqStr(a, "oferta")}`,
      `Modelo: ${str(a, "modelo")}`,
      `Sectores de interés: ${list(a, "sectores").join(", ")}`,
      `Tamaño objetivo: ${str(a, "tamano", "por definir")}`,
      `Problema: ${reqStr(a, "dolor")}`,
      `Rol comprador: ${str(a, "decision_maker", "por determinar")}`,
      `Canales: ${list(a, "canales").join(", ") || "por definir"}`,
      `Restricciones conocidas: ${str(a, "restricciones", "no indicadas")}`,
    ].join("\n");
    const raw = await ctx.ai.completeJson<ProspectingPlan>(
      [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userContext },
      ],
      {
        expectedShape:
          "{ score, icp[], publicSignals[], researchChecklist[], outreachAngles[], qualificationQuestions[], complianceNotes[] }",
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
