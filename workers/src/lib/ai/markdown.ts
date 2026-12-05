import type { AICapability, ToolAnswers, ToolResult } from "../types";

/**
 * Convierte la salida estructurada de una herramienta en un documento Markdown
 * generado por el propio asistente. Además del volcado ordenado del JSON, pide
 * contenido sugerido y próximos pasos.
 *
 * Es best-effort: si la llamada falla, la herramienta sigue devolviendo su
 * resultado estructurado y la UI cae al JSON.
 */
export interface ToolMarkdownInput {
  title: string;
  category: string;
  answers: ToolAnswers;
  result: ToolResult;
}

const SYSTEM_PROMPT = `Eres el asistente de IA de Mi Suite. Recibes la salida estructurada de una herramienta interna y debes convertirla en un documento Markdown claro, útil y listo para copiar.

Reglas:
- Responde en español, con tono directo y profesional.
- Empieza con un resumen ejecutivo de 2-3 líneas.
- Organiza el contenido con encabezados "##".
- Usa tablas Markdown para datos tabulares (paletas, tokens, métricas, precios, comparativas).
- Conserva TODOS los datos relevantes del JSON; no omitas campos ni valores.
- Añade una sección "## Contenido sugerido" con copy listo para usar (titulares, descripciones, CTAs, nombres o mensajes) derivado del brief y del resultado.
- Añade una sección "## Siguientes pasos" con 3-5 acciones concretas y priorizadas.
- Si el resultado no incluye algún dato, indícalo como "pendiente" en vez de inventarlo.
- No envuelvas el documento completo en un bloque de código.
- Devuelve solo Markdown, sin texto fuera del documento.`;

/** Quita fences que envuelvan todo el documento. */
export function stripOuterFence(markdown: string): string {
  const trimmed = markdown.trim();
  const match = trimmed.match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/i);
  return (match?.[1] ?? trimmed).trim();
}

export async function buildToolMarkdown(
  ai: AICapability,
  input: ToolMarkdownInput,
): Promise<string> {
  const payload = {
    herramienta: input.title,
    categoria: input.category,
    respuestas: input.answers,
    puntuacion: input.result.score,
    datos: input.result.data,
    texto: input.result.text,
    prompt: input.result.prompt,
  };

  const serialized = JSON.stringify(payload).slice(0, 14_000);

  const res = await ai.complete(
    [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: `Resultado de la herramienta "${input.title}" (${input.category}):\n\n${serialized}`,
      },
    ],
    { temperature: 0.4, maxTokens: 1_800 },
  );

  return stripOuterFence(res.text);
}
