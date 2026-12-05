/**
 * brand-kit — sistema de identidad técnica de producto.
 *
 * Genera tokens de diseño, escala tipográfica, paleta semántica, voz UI y
 * principios de escritura. NO produce logos, claims de terceros ni activos
 * gráficos: entrega el sistema que alimenta la implementación en Tailwind/CSS.
 *
 * Tipo: analítica/generativa. Llama a la IA con `completeJson` y normaliza
 * la salida para que un campo raro no rompa toda la respuesta.
 */
import type { Tool, ToolContext, ToolResult } from "@workers/lib/types";
import { assemblePrompt, type PromptSection } from "@workers/lib/prompt";
import { reqStr } from "../Domain/Answers";
import {
  asArray,
  asRecord,
  asString,
  asStringList,
} from "../Adapters/AiOutput";
import { toolMeta } from "../Domain/Result";

// ---------------------------------------------------------------------------
// Tipos internos del informe
// ---------------------------------------------------------------------------

interface ColorToken {
  name: string; // p. ej. "brand-primary"
  hex: string; // p. ej. "#1E40AF"
  usage: string; // cuándo usarlo
}

interface TypographyToken {
  role: string; // "heading-xl", "body-sm", etc.
  fontFamily: string;
  size: string; // en rem o px
  weight: string;
  lineHeight: string;
}

interface VoicePrinciple {
  principle: string; // nombre corto
  do: string; // ejemplo de texto correcto
  dont: string; // ejemplo de texto incorrecto
}

interface BrandKitReport {
  productName: string;
  tagline: string; // frase de posicionamiento (no slogan de marketing)
  palette: ColorToken[]; // colores semánticos con nombre CSS-token
  typography: TypographyToken[];
  spacingScale: string[]; // escala en rem: "0.25", "0.5", "1", …
  borderRadius: string; // token base de redondez
  shadowStyle: string; // descripción del estilo de sombra
  voice: VoicePrinciple[]; // principios de voz UI
  writingRules: string[]; // reglas de estilo de escritura (máx. 8)
  cssVariables: string; // bloque :root { … } listo para pegar
}

// ---------------------------------------------------------------------------
// System prompt para el modelo
// ---------------------------------------------------------------------------

const SYSTEM_PROMPT = `Eres un diseñador de sistemas de identidad de producto senior. \
Tu trabajo es producir sistemas de diseño técnicos y accionables: tokens CSS, \
escala tipográfica, paleta semántica y voz UI. No produces logotipos, assets \
gráficos ni claims de marca de terceros.

Devuelve ÚNICAMENTE un objeto JSON con esta forma exacta:
{
  "productName": string,
  "tagline": string,                // posicionamiento en ≤12 palabras
  "palette": [
    { "name": string, "hex": string, "usage": string }
  ],
  "typography": [
    { "role": string, "fontFamily": string, "size": string, "weight": string, "lineHeight": string }
  ],
  "spacingScale": string[],         // valores en rem, p. ej. ["0.25","0.5","1","1.5","2","3","4","6","8"]
  "borderRadius": string,           // p. ej. "0.5rem"
  "shadowStyle": string,            // descripción del sistema de sombras
  "voice": [
    { "principle": string, "do": string, "dont": string }
  ],
  "writingRules": string[],         // reglas de escritura UI, máx. 8 ítems
  "cssVariables": string            // bloque :root { --color-brand-primary: #…; … } completo
}

Reglas:
- La paleta incluye siempre: brand-primary, brand-secondary, surface, surface-alt, text-primary,
  text-secondary, border, error, success, warning.
- Los tokens tipográficos cubren: display, heading-xl, heading-lg, heading-md, body-lg,
  body-md, body-sm, caption, label, code.
- cssVariables es un string multilínea con indentación de 2 espacios dentro de :root {}.
- Adapta todo al sector, audiencia y personalidad indicados: no uses valores genéricos de plantilla.
- Responde en español (labels, usage, principios de voz). Sin markdown, sin bloques de código: solo JSON.`;

// ---------------------------------------------------------------------------
// Normalización de la salida del modelo
// ---------------------------------------------------------------------------

function normalize(raw: unknown): BrandKitReport {
  const r = asRecord(raw);

  const palette: ColorToken[] = asArray(r.palette).map((item) => {
    const p = asRecord(item);
    return {
      name: asString(p.name, "token"),
      hex: asString(p.hex, "#000000"),
      usage: asString(p.usage),
    };
  });

  const typography: TypographyToken[] = asArray(r.typography).map((item) => {
    const t = asRecord(item);
    return {
      role: asString(t.role, "body-md"),
      fontFamily: asString(t.fontFamily, "sans-serif"),
      size: asString(t.size, "1rem"),
      weight: asString(t.weight, "400"),
      lineHeight: asString(t.lineHeight, "1.5"),
    };
  });

  const voice: VoicePrinciple[] = asArray(r.voice).map((item) => {
    const v = asRecord(item);
    return {
      principle: asString(v.principle),
      do: asString(v.do),
      dont: asString(v.dont),
    };
  });

  return {
    productName: asString(r.productName),
    tagline: asString(r.tagline),
    palette,
    typography,
    spacingScale: asStringList(r.spacingScale),
    borderRadius: asString(r.borderRadius, "0.375rem"),
    shadowStyle: asString(r.shadowStyle),
    voice,
    writingRules: asStringList(r.writingRules),
    cssVariables: asString(r.cssVariables),
  };
}

// ---------------------------------------------------------------------------
// Secciones del prompt ensamblado (contexto para el modelo)
// ---------------------------------------------------------------------------

const SECTIONS: PromptSection[] = [
  { key: "producto", title: "PRODUCTO" },
  { key: "sector", title: "SECTOR Y AUDIENCIA" },
  { key: "personalidad", title: "PERSONALIDAD DE MARCA" },
  { key: "referentes", title: "REFERENTES VISUALES" },
  { key: "colores_base", title: "COLORES BASE (si los hay)" },
  { key: "tipografia_pref", title: "PREFERENCIAS TIPOGRÁFICAS" },
  { key: "tono_voz", title: "TONO DE VOZ" },
];

// ---------------------------------------------------------------------------
// Definición de la herramienta
// ---------------------------------------------------------------------------

export const tool: Tool = {
  slug: "brand-kit",
  title: "Brand Kit",
  description:
    "Genera el sistema de identidad técnica de tu producto: tokens de color, tipografía, espaciado, sombras y voz UI listos para implementar en Tailwind/CSS.",
  category: "diseño",
  icon: "🎨",
  output: "json",
  questions: [
    {
      type: "text",
      id: "producto",
      label: "Nombre y descripción corta del producto",
      placeholder:
        "Vela — plataforma de gestión de proyectos para agencias creativas",
      description: "Una línea: nombre + qué hace + para quién.",
      required: true,
      minLength: 10,
    },
    {
      type: "single",
      id: "sector",
      label: "Sector principal",
      required: true,
      options: [
        {
          value: "SaaS / tecnología",
          label: "SaaS / tecnología",
          hint: "Startups, herramientas digitales",
        },
        { value: "Salud y bienestar", label: "Salud y bienestar" },
        { value: "Educación", label: "Educación" },
        { value: "Finanzas / fintech", label: "Finanzas / fintech" },
        { value: "E-commerce / retail", label: "E-commerce / retail" },
        { value: "Agencias y creativos", label: "Agencias y creativos" },
        { value: "Industria / logística", label: "Industria / logística" },
        { value: "Inmobiliario", label: "Inmobiliario" },
        { value: "Legal / compliance", label: "Legal / compliance" },
        { value: "Otro", label: "Otro" },
      ],
    },
    {
      type: "single",
      id: "personalidad",
      label: "Personalidad predominante de la marca",
      required: true,
      options: [
        {
          value: "Confiable y serio",
          label: "Confiable y serio",
          hint: "Datos, seguridad, estabilidad",
        },
        {
          value: "Moderno y minimalista",
          label: "Moderno y minimalista",
          hint: "Limpio, eficiente",
        },
        {
          value: "Cercano y humano",
          label: "Cercano y humano",
          hint: "Cálido, empático",
        },
        {
          value: "Atrevido y creativo",
          label: "Atrevido y creativo",
          hint: "Disruptivo, expresivo",
        },
        {
          value: "Técnico y preciso",
          label: "Técnico y preciso",
          hint: "Para desarrolladores o expertos",
        },
        {
          value: "Premium y sofisticado",
          label: "Premium y sofisticado",
          hint: "Lujo, exclusividad",
        },
        {
          value: "Juguetón y energético",
          label: "Juguetón y energético",
          hint: "Joven, dinámico",
        },
      ],
    },
    {
      type: "multi",
      id: "referentes",
      label: "Referentes visuales (productos que admiras estéticamente)",
      description: "Solo para orientar el estilo, no para copiar.",
      options: [
        { value: "Linear", label: "Linear", hint: "Dark, denso, preciso" },
        { value: "Notion", label: "Notion", hint: "Limpio, tipográfico" },
        { value: "Stripe", label: "Stripe", hint: "Gradientes, confianza" },
        { value: "Vercel", label: "Vercel", hint: "Minimalismo oscuro" },
        { value: "Figma", label: "Figma", hint: "Vibrante, moderno" },
        { value: "Loom", label: "Loom", hint: "Cálido, amigable" },
        { value: "Intercom", label: "Intercom", hint: "Azul, corporativo" },
        { value: "Ninguno en particular", label: "Ninguno en particular" },
      ],
    },
    {
      type: "text",
      id: "colores_base",
      label: "¿Tienes colores base ya definidos?",
      placeholder: "#1E3A8A, #F59E0B — o escribe 'ninguno'",
      description: "Hexadecimales, si los hay. Si no, déjalo vacío.",
    },
    {
      type: "single",
      id: "tipografia_pref",
      label: "Preferencia tipográfica",
      options: [
        {
          value: "Sans-serif geométrica",
          label: "Sans-serif geométrica",
          hint: "Inter, Geist, DM Sans",
        },
        {
          value: "Sans-serif humanista",
          label: "Sans-serif humanista",
          hint: "Plus Jakarta, Nunito",
        },
        {
          value: "Serif editorial",
          label: "Serif editorial",
          hint: "Playfair, Lora",
        },
        {
          value: "Monospace técnica",
          label: "Monospace técnica",
          hint: "JetBrains Mono, Fira Code",
        },
        { value: "Sin preferencia", label: "Sin preferencia" },
      ],
    },
    {
      type: "single",
      id: "tono_voz",
      label: "Tono de voz en la interfaz",
      options: [
        {
          value: "Formal y directo",
          label: "Formal y directo",
          hint: "Sin coloquialismos",
        },
        {
          value: "Conversacional",
          label: "Conversacional",
          hint: "Natural, como hablar",
        },
        {
          value: "Técnico y preciso",
          label: "Técnico y preciso",
          hint: "Para usuarios expertos",
        },
        {
          value: "Motivador y positivo",
          label: "Motivador y positivo",
          hint: "CTAs energéticos",
        },
        {
          value: "Neutro y funcional",
          label: "Neutro y funcional",
          hint: "Sin personalidad marcada",
        },
      ],
    },
    {
      type: "boolean",
      id: "dark_mode",
      label: "¿El producto necesita un modo oscuro (dark mode)?",
    },
    {
      type: "textarea",
      id: "contexto_extra",
      label:
        "Contexto adicional (competidores, restricciones, público objetivo detallado)",
      placeholder:
        "Competimos con Asana; nuestros usuarios son directores de arte de 30-45 años…",
    },
  ],

  async run(ctx: ToolContext): Promise<ToolResult> {
    const a = ctx.answers;

    // Obligatorio: sin producto no hay identidad
    reqStr(a, "producto");

    // Ensambla el contexto para el modelo como prompt estructurado
    const contexto = assemblePrompt(
      { answers: a },
      {
        tool,
        questions: tool.questions,
        sections: SECTIONS,
        technical: false,
        intro:
          "A partir del brief de producto, genera el sistema de identidad técnica completo. \
Adapta cada decisión al sector, audiencia y personalidad indicados. \
Entrega JSON exacto sin explicaciones.",
      },
    );

    const darkMode = a["dark_mode"] === true || a["dark_mode"] === "true";
    const userPrompt = `${contexto}\n\nModo oscuro requerido: ${darkMode ? "sí — incluye tokens dark en cssVariables" : "no"}.`;

    const raw = await ctx.ai.completeJson<BrandKitReport>(
      [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
      {
        expectedShape:
          "{ productName, tagline, palette[], typography[], spacingScale[], borderRadius, shadowStyle, voice[], writingRules[], cssVariables }",
        maxRetries: 1,
      },
    );

    const data = normalize(raw);

    return {
      slug: tool.slug,
      ok: true,
      data,
      meta: toolMeta(ctx),
    };
  },
};
