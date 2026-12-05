/**
 * security-check — auditoría de seguridad con score 0–100 y plan de remediación.
 *
 * Tipo: analítica/scoring. Usa `completeJson` con un system prompt experto y
 * normaliza la salida del modelo (nunca confía en el JSON crudo).
 */
import type { Tool, ToolContext, ToolResult } from "@workers/lib/types";
import { bool, list, str } from "../Domain/Answers";
import {
  asNumber,
  asRecord,
  asString,
  asStringList,
  clampScore,
} from "../Adapters/AiOutput";
import { toolMeta } from "../Domain/Result";

type Severity = "critical" | "high" | "medium" | "low";

interface Finding {
  title: string;
  severity: Severity;
  category: string;
  impact: string;
  remediation: string;
  references: string[];
}

interface SecurityReport {
  score: number;
  verdict: string;
  summary: string;
  findings: Finding[];
  attackSurface: string[];
  quickWins: string[];
  roadmap: { phase: string; actions: string[] }[];
}

const SEVERITIES: Severity[] = ["critical", "high", "medium", "low"];

const SYSTEM_PROMPT = `Eres un auditor de seguridad de aplicaciones (AppSec) senior. Tu especialidad: OWASP Top 10 (2021), OWASP ASVS 4.0 y arquitecturas serverless sobre Cloudflare Workers, Postgres (Neon) y Better Auth.

TAREA
Evalúa ÚNICAMENTE el stack descrito por el usuario. No asumas controles que no se mencionan: si un control no aparece, trátalo como ausente y dilo. Si falta información crítica, indícalo en "summary" en lugar de inventarla.

SALIDA
Devuelve SOLO un objeto JSON válido, con EXACTAMENTE estas claves y ningún texto adicional (sin markdown, sin bloques de código, sin comentarios):
{
  "score": number,               // entero 0-100; ver rúbrica
  "verdict": string,             // máx 8 palabras, p. ej. "Riesgo alto en autorización"
  "summary": string,             // 2-4 frases: estado real, riesgo dominante y qué falta saber
  "findings": [
    {
      "title": string,           // nombre corto y específico del hallazgo
      "severity": "critical" | "high" | "medium" | "low",
      "category": string,        // Auth, Autorización/RLS, Validación de entrada, Secretos, CORS, Rate limiting, Webhooks, Uploads, Dependencias, Observabilidad
      "impact": string,          // qué permite explotar y con qué consecuencia concreta
      "remediation": string,     // qué cambiar y dónde; acción verificable
      "references": string[]     // OWASP/ASVS o documentación oficial; vacío si no aplica
    }
  ],
  "attackSurface": string[],     // superficies expuestas: endpoints, webhooks, uploads, tokens, admin...
  "quickWins": string[],         // arreglos < 1 día, ordenados por impacto
  "roadmap": [{ "phase": string, "actions": string[] }]  // 2-4 fases priorizadas
}

RÚBRICA DEL SCORE
- 90-100: controles clave presentes y bien aplicados; solo riesgos menores.
- 70-89: base sólida con brechas acotadas.
- 50-69: brechas relevantes en autorización, validación o secretos.
- 30-49: fallo estructural (p. ej. autorización solo en cliente, secretos expuestos).
- 0-29: sin controles básicos o exposición crítica activa.
Un hallazgo "critical" sin mitigar limita el score a 40 o menos; un "high" sin mitigar, a 65 o menos.

REGLAS
- Un hallazgo = un riesgo accionable y verificable; nada de consejos genéricos ("usa HTTPS", "sé cuidadoso").
- No inventes CVEs, versiones ni vulnerabilidades no deducibles del contexto.
- Prioriza: identidad derivada del servidor, RLS/aislamiento multi-tenant, secretos, validación de entrada, CORS, rate limiting, webhooks sin firma y uploads sin validación.
- No repitas el mismo riesgo en varios hallazgos.
- Responde en español. Solo JSON.`;

const normalize = (raw: unknown): SecurityReport => {
  const r = asRecord(raw);
  const findings = Array.isArray(r.findings)
    ? r.findings.map((f) => {
        const rec = asRecord(f);
        const sev = asString(rec.severity).toLowerCase() as Severity;
        return {
          title: asString(rec.title, "Hallazgo sin título"),
          severity: SEVERITIES.includes(sev) ? sev : ("medium" as Severity),
          category: asString(rec.category, "General"),
          impact: asString(rec.impact),
          remediation: asString(rec.remediation),
          references: asStringList(rec.references),
        } satisfies Finding;
      })
    : [];

  const roadmap = Array.isArray(r.roadmap)
    ? r.roadmap.map((p) => {
        const rec = asRecord(p);
        return {
          phase: asString(rec.phase, "Fase"),
          actions: asStringList(rec.actions),
        };
      })
    : [];

  return {
    score: clampScore(r.score),
    verdict: asString(r.verdict, "Sin veredicto"),
    summary: asString(r.summary),
    findings,
    attackSurface: asStringList(r.attackSurface),
    quickWins: asStringList(r.quickWins),
    roadmap,
  };
};

export const tool: Tool = {
  slug: "security-check",
  title: "Security Check",
  description:
    "Audita tu arquitectura y devuelve un score de seguridad con hallazgos priorizados y plan de remediación.",
  category: "seguridad",
  icon: "🛡️",
  output: "json",
  questions: [
    {
      type: "multi",
      id: "superficies",
      label: "¿Qué superficies exponéis?",
      required: true,
      options: [
        { value: "API REST", label: "API REST" },
        { value: "Webhooks entrantes", label: "Webhooks entrantes" },
        { value: "Webhooks salientes", label: "Webhooks salientes" },
        { value: "Subida de archivos", label: "Subida de archivos" },
        { value: "Panel de admin", label: "Panel de admin" },
        { value: "API pública / tokens", label: "API pública / tokens" },
        { value: "Integraciones OAuth", label: "Integraciones OAuth" },
        { value: "Cron / jobs", label: "Cron / jobs" },
      ],
    },
    {
      type: "single",
      id: "auth",
      label: "Autenticación",
      required: true,
      options: [
        { value: "Better Auth", label: "Better Auth" },
        {
          value: "Otro proveedor gestionado",
          label: "Otro proveedor gestionado",
        },
        { value: "JWT propio", label: "JWT propio" },
        { value: "Sesiones en DB", label: "Sesiones en DB" },
        {
          value: "Sin auth todavía",
          label: "Sin auth todavía",
          hint: "Riesgo alto",
        },
      ],
    },
    {
      type: "single",
      id: "autorizacion",
      label: "Autorización / aislamiento de datos",
      required: true,
      options: [
        { value: "RLS en Postgres", label: "RLS en Postgres" },
        {
          value: "Comprobación en app (owner_id)",
          label: "Comprobación en app (owner_id)",
        },
        { value: "Ambas", label: "Ambas" },
        { value: "No definida", label: "No definida", hint: "Riesgo crítico" },
      ],
    },
    {
      type: "multi",
      id: "datos_sensibles",
      label: "¿Qué datos sensibles manejáis?",
      options: [
        { value: "PII (nombre, email, teléfono)", label: "PII" },
        { value: "Datos de pago", label: "Datos de pago" },
        {
          value: "Credenciales de terceros",
          label: "Credenciales de terceros",
        },
        { value: "Datos de salud", label: "Datos de salud" },
        { value: "Contenido de clientes", label: "Contenido de clientes" },
        { value: "Ninguno relevante", label: "Ninguno relevante" },
      ],
    },
    {
      type: "single",
      id: "secretos",
      label: "Gestión de secretos",
      required: true,
      options: [
        {
          value: "Wrangler secrets",
          label: "Wrangler secrets",
          hint: "Correcto en Workers",
        },
        {
          value: "Variables de entorno del host",
          label: "Variables de entorno del host",
        },
        { value: "En la DB", label: "En la DB" },
        { value: "En el repo", label: "En el repo", hint: "Crítico" },
      ],
    },
    {
      type: "multi",
      id: "controles",
      label: "Controles ya implementados",
      options: [
        {
          value: "Validación de entrada (zod)",
          label: "Validación de entrada (zod)",
        },
        { value: "Rate limiting", label: "Rate limiting" },
        { value: "CORS restringido", label: "CORS restringido" },
        { value: "Webhooks con HMAC", label: "Webhooks con HMAC" },
        {
          value: "Cifrado AES-256-GCM",
          label: "Cifrado de secretos (AES-256-GCM)",
        },
        { value: "Logs de auditoría", label: "Logs de auditoría" },
        { value: "Cabeceras de seguridad", label: "Cabeceras de seguridad" },
        { value: "Ninguno", label: "Ninguno" },
      ],
    },
    {
      type: "textarea",
      id: "arquitectura",
      label: "Describe la arquitectura en 3-5 líneas",
      placeholder:
        "Astro en Pages, Hono en Workers, Neon Postgres, Better Auth, webhooks Stripe…",
      required: true,
    },
    {
      type: "boolean",
      id: "produccion",
      label: "¿Ya está en producción con usuarios reales?",
    },
  ],

  async run(ctx: ToolContext): Promise<ToolResult> {
    const a = ctx.answers;

    const contexto = [
      `Superficies expuestas: ${list(a, "superficies").join(", ") || "no especificadas"}`,
      `Autenticación: ${str(a, "auth", "no especificada")}`,
      `Autorización/aislamiento: ${str(a, "autorizacion", "no especificada")}`,
      `Datos sensibles: ${list(a, "datos_sensibles").join(", ") || "no especificados"}`,
      `Gestión de secretos: ${str(a, "secretos", "no especificada")}`,
      `Controles implementados: ${list(a, "controles").join(", ") || "ninguno"}`,
      `En producción: ${bool(a, "produccion") ? "sí" : "no"}`,
      "",
      "Arquitectura:",
      str(a, "arquitectura"),
    ].join("\n");

    const report = await ctx.ai.completeJson<SecurityReport>(
      [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: contexto },
      ],
      {
        expectedShape:
          "{ score, verdict, summary, findings[], attackSurface[], quickWins[], roadmap[] }",
        maxRetries: 1,
      },
    );

    const normalized = normalize(report);

    return {
      slug: tool.slug,
      ok: true,
      data: normalized,
      score: normalized.score,
      meta: { ...toolMeta(ctx), usage: undefined },
    };
  },
};

/** Reexportado para tests de normalización. */
export const __test = { normalize, asNumber };
