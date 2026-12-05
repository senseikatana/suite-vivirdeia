/**
 * ads-spy — analiza creatividades competitivas proporcionadas manualmente.
 * No consulta plataformas, no hace scraping y no automatiza extracción.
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

interface AdAnalysis {
  score: number;
  summary: string;
  patterns: {
    pattern: string;
    evidence: string;
    confidence: "alta" | "media" | "baja";
  }[];
  hooks: { hook: string; mechanism: string; adaptation: string }[];
  gaps: string[];
  testPlan: { hypothesis: string; variant: string; metric: string }[];
  risks: string[];
}

const SYSTEM_PROMPT = `Eres un analista senior de creatividad publicitaria y experimentación. Tu trabajo es extraer patrones observables de los anuncios que el usuario aporta MANUALMENTE y convertirlos en hipótesis de test originales y medibles.

ALCANCE
Analiza solo el material pegado por el usuario (textos, descripciones, URLs y notas). No accedas a plataformas, no completes datos no visibles y no supongas métricas.

SALIDA
Devuelve SOLO un objeto JSON válido con estas claves exactas y nada más (sin markdown):
{
  "score": number,               // 0-100: calidad y evidencia del análisis (no rendimiento de los anuncios)
  "summary": string,             // 3-5 frases: patrones dominantes y límites del análisis
  "patterns": [
    {
      "pattern": string,         // patrón creativo observado
      "evidence": string,        // fragmento concreto que lo sustenta
      "confidence": "alta" | "media" | "baja"
    }
  ],
  "hooks": [
    {
      "hook": string,            // mecanismo de atención observado
      "mechanism": string,       // por qué funciona (psicológica o estructuralmente)
      "adaptation": string       // adaptación ORIGINAL para el producto del usuario
    }
  ],
  "gaps": string[],              // qué falta para concluir (datos, formatos, muestras)
  "testPlan": [
    {
      "hypothesis": string,      // hipótesis falsable
      "variant": string,         // variante concreta a probar
      "metric": string           // métrica primaria y criterio de éxito
    }
  ],
  "risks": string[]              // riesgos de copia, claims, marca o cumplimiento
}

REGLAS
- Distingue explícitamente observación de inferencia; cada patrón cita el fragmento que lo sustenta.
- No afirmes resultados, ROAS, CTR ni causalidad sin datos del usuario.
- No reproduzcas literalmente anuncios ajenos: propón adaptaciones originales.
- No sugieras scraping, elusión de acceso, copia de marca ni claims engañosos.
- Si la muestra es pequeña, dilo y baja la confianza; no generalices.
- Responde en español. Solo JSON.`;

function normalize(raw: unknown): AdAnalysis {
  const r = asRecord(raw);
  const patterns = asArray(r.patterns).map((item) => {
    const x = asRecord(item);
    const c = asString(x.confidence).toLowerCase();
    return {
      pattern: asString(x.pattern),
      evidence: asString(x.evidence),
      confidence: (c === "alta" || c === "media" ? c : "baja") as
        "alta" | "media" | "baja",
    };
  });
  const hooks = asArray(r.hooks).map((item) => {
    const x = asRecord(item);
    return {
      hook: asString(x.hook),
      mechanism: asString(x.mechanism),
      adaptation: asString(x.adaptation),
    };
  });
  const testPlan = asArray(r.testPlan).map((item) => {
    const x = asRecord(item);
    return {
      hypothesis: asString(x.hypothesis),
      variant: asString(x.variant),
      metric: asString(x.metric),
    };
  });
  return {
    score: clampScore(r.score),
    summary: asString(r.summary),
    patterns,
    hooks,
    gaps: asStringList(r.gaps),
    testPlan,
    risks: asStringList(r.risks),
  };
}

export const tool: Tool = {
  slug: "ads-spy",
  title: "Ad Creative Review",
  description:
    "Analiza anuncios de referencia que aportas manualmente y convierte patrones observables en hipótesis de test originales.",
  category: "publicidad",
  icon: "🔎",
  output: "json",
  questions: [
    {
      type: "text",
      id: "producto",
      label: "Producto o servicio propio",
      required: true,
    },
    {
      type: "text",
      id: "audiencia",
      label: "Audiencia objetivo",
      required: true,
    },
    {
      type: "single",
      id: "canal",
      label: "Canal / formato a analizar",
      required: true,
      options: [
        { value: "Meta feed", label: "Meta feed" },
        { value: "Meta stories/reels", label: "Meta stories / reels" },
        { value: "TikTok", label: "TikTok" },
        { value: "YouTube", label: "YouTube" },
        { value: "Search", label: "Search" },
        { value: "LinkedIn", label: "LinkedIn" },
        { value: "otro", label: "Otro" },
      ],
    },
    {
      type: "textarea",
      id: "referencias",
      label: "Pega aquí anuncios o descripciones observadas manualmente",
      description:
        "Incluye texto, formato y contexto visible. No pegues datos privados.",
      required: true,
      minLength: 20,
    },
    {
      type: "multi",
      id: "objetivos",
      label: "Objetivo de campaña",
      options: [
        { value: "awareness", label: "Conocimiento" },
        { value: "trafico", label: "Tráfico" },
        { value: "leads", label: "Leads" },
        { value: "ventas", label: "Ventas" },
        { value: "retencion", label: "Retención" },
      ],
    },
    {
      type: "textarea",
      id: "restricciones",
      label: "Restricciones de marca, claims o cumplimiento",
      description: "Claims no permitidos, regulación aplicable, tono…",
    },
  ],
  async run(ctx: ToolContext): Promise<ToolResult> {
    const a = ctx.answers;
    const userContext = [
      `Producto propio: ${reqStr(a, "producto")}`,
      `Audiencia: ${reqStr(a, "audiencia")}`,
      `Canal/formato: ${str(a, "canal")}`,
      `Objetivos: ${list(a, "objetivos").join(", ") || "no especificados"}`,
      `Restricciones: ${str(a, "restricciones", "no indicadas")}`,
      "Referencias aportadas manualmente:",
      reqStr(a, "referencias"),
    ].join("\n");
    const raw = await ctx.ai.completeJson<AdAnalysis>(
      [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userContext },
      ],
      {
        expectedShape:
          "{ score, summary, patterns[], hooks[], gaps[], testPlan[], risks[] }",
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
