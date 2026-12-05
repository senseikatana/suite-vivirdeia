/**
 * Utilidades puras para la base de conocimiento.
 *
 * No tocan base de datos ni red: se pueden probar en aislamiento y reutilizar
 * tanto en el servidor SSR como en Workers.
 */

const TERM_RE = /[\p{L}\p{N}][\p{L}\p{N}_-]{2,}/gu;

/** Términos significativos de una consulta (minúsculas, sin duplicados). */
export function knowledgeTerms(query: string, minLength = 4): string[] {
  const terms = (query.toLowerCase().match(TERM_RE) ?? [])
    .filter((term) => term.length >= minLength)
    .map((term) => term.normalize("NFC"));

  return [...new Set(terms)].slice(0, 32);
}

/** Normaliza saltos de línea y espacios sin perder la estructura de párrafos. */
export function normalizeKnowledgeText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Divide un texto en fragmentos de tamaño acotado. Respeta párrafos y, si uno
 * es demasiado largo, lo parte por frases.
 */
export function splitKnowledgeChunks(text: string, maxChars = 1_600): string[] {
  const clean = normalizeKnowledgeText(text);
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const paragraphs = clean
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const paragraph of paragraphs.length ? paragraphs : [clean]) {
    if (paragraph.length <= maxChars) {
      chunks.push(paragraph);
      continue;
    }

    const sentences = paragraph.split(/(?<=[.!?…])\s+/);
    let buffer = "";
    for (const sentence of sentences) {
      const next = buffer ? `${buffer} ${sentence}` : sentence;
      if (next.length > maxChars && buffer) {
        chunks.push(buffer.trim());
        buffer = sentence;
      } else {
        buffer = next;
      }
    }
    if (buffer.trim()) chunks.push(buffer.trim());
  }

  return chunks;
}

/**
 * Elige el fragmento (o fragmentos) más relevante para la consulta y lo recorta
 * al presupuesto indicado. Si no hay coincidencias, devuelve el inicio.
 */
export function selectKnowledgeExcerpt(
  content: string,
  query: string,
  maxChars = 1_400,
): string {
  const chunks = splitKnowledgeChunks(content, Math.max(400, maxChars));
  if (!chunks.length) return "";
  if (chunks.length === 1) return chunks[0]!.slice(0, maxChars);

  const terms = knowledgeTerms(query);
  const scored = chunks.map((chunk, index) => {
    const lower = chunk.toLowerCase();
    let score = 0;
    for (const term of terms) {
      if (lower.includes(term)) score += 1;
    }
    return { chunk, index, score };
  });

  scored.sort((a, b) => b.score - a.score || a.index - b.index);

  const matched = scored.filter((item) => item.score > 0).slice(0, 3);
  const picked = (matched.length ? matched : scored.slice(0, 1)).sort(
    (a, b) => a.index - b.index,
  );

  let excerpt = "";
  for (const item of picked) {
    if (!excerpt) {
      excerpt = item.chunk;
    } else if (excerpt.length + item.chunk.length + 2 <= maxChars) {
      excerpt += `\n\n${item.chunk}`;
    }
  }

  return excerpt.slice(0, maxChars).trim();
}

/** Bloques listos para inyectar en el prompt del asistente. */
export function knowledgeToPrompt(
  docs: { title: string; excerpt: string }[],
): string {
  if (!docs.length) return "";
  const blocks = docs.map((doc) => `## ${doc.title}\n${doc.excerpt}`.trim());
  return blocks.join("\n\n");
}
