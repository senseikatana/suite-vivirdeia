import { and, desc, eq, sql } from "drizzle-orm";
import { knowledgeDoc } from "@workers/db/schema";
import {
  knowledgeTerms,
  knowledgeToPrompt,
  selectKnowledgeExcerpt,
} from "@workers/lib/knowledge/text";
import { getDb } from "./db";
import type { ServerEnv } from "./env";

export interface KnowledgeSummary {
  id: string;
  title: string;
  sourceUrl: string | null;
  tags: string | null;
  enabled: boolean;
  visibility: string;
  chars: number;
  updatedAt: string;
}

export interface KnowledgeDocument extends KnowledgeSummary {
  content: string;
  createdAt: string;
}

export interface KnowledgeInput {
  title: string;
  content: string;
  sourceUrl?: string | null;
  tags?: string | null;
  enabled?: boolean;
  visibility?: "private" | "public";
}

export type KnowledgePatch = Partial<KnowledgeInput>;

export interface RetrievedKnowledge {
  id: string;
  title: string;
  excerpt: string;
  score: number;
}

function toSummary(row: {
  id: string;
  title: string;
  sourceUrl: string | null;
  tags: string | null;
  enabled: boolean;
  visibility: string;
  chars: number;
  updatedAt: Date;
}): KnowledgeSummary {
  return {
    id: row.id,
    title: row.title,
    sourceUrl: row.sourceUrl,
    tags: row.tags,
    enabled: row.enabled,
    visibility: row.visibility,
    chars: Number(row.chars) || 0,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toDocument(row: {
  id: string;
  title: string;
  content: string;
  sourceUrl: string | null;
  tags: string | null;
  enabled: boolean;
  visibility: string;
  createdAt: Date;
  updatedAt: Date;
}): KnowledgeDocument {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    sourceUrl: row.sourceUrl,
    tags: row.tags,
    enabled: row.enabled,
    visibility: row.visibility,
    chars: row.content.length,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listKnowledgeDocs(
  env: ServerEnv,
  ownerId: string,
): Promise<KnowledgeSummary[]> {
  if (!env.DATABASE_URL) return [];
  try {
    const db = getDb(env);
    const rows = await db
      .select({
        id: knowledgeDoc.id,
        title: knowledgeDoc.title,
        sourceUrl: knowledgeDoc.sourceUrl,
        tags: knowledgeDoc.tags,
        enabled: knowledgeDoc.enabled,
        visibility: knowledgeDoc.visibility,
        chars: sql<number>`length(${knowledgeDoc.content})`,
        updatedAt: knowledgeDoc.updatedAt,
      })
      .from(knowledgeDoc)
      .where(eq(knowledgeDoc.ownerId, ownerId))
      .orderBy(desc(knowledgeDoc.updatedAt));

    return rows.map(toSummary);
  } catch (err) {
    console.error("[knowledge] no se pudo listar", err);
    return [];
  }
}

export async function getKnowledgeDoc(
  env: ServerEnv,
  ownerId: string,
  id: string,
): Promise<KnowledgeDocument | null> {
  if (!env.DATABASE_URL) return null;
  try {
    const db = getDb(env);
    const [row] = await db
      .select()
      .from(knowledgeDoc)
      .where(and(eq(knowledgeDoc.id, id), eq(knowledgeDoc.ownerId, ownerId)))
      .limit(1);

    return row ? toDocument(row) : null;
  } catch (err) {
    console.error("[knowledge] no se pudo leer", err);
    return null;
  }
}

export async function createKnowledgeDoc(
  env: ServerEnv,
  ownerId: string,
  input: KnowledgeInput,
): Promise<KnowledgeDocument | null> {
  if (!env.DATABASE_URL) return null;
  try {
    const db = getDb(env);
    const [row] = await db
      .insert(knowledgeDoc)
      .values({
        ownerId,
        title: input.title.trim().slice(0, 160),
        content: input.content.trim(),
        sourceUrl: input.sourceUrl?.trim() || null,
        tags: input.tags?.trim() || null,
        enabled: input.enabled ?? true,
        visibility: input.visibility === "public" ? "public" : "private",
      })
      .returning();

    return row ? toDocument(row) : null;
  } catch (err) {
    console.error("[knowledge] no se pudo crear", err);
    return null;
  }
}

export async function updateKnowledgeDoc(
  env: ServerEnv,
  ownerId: string,
  id: string,
  patch: KnowledgePatch,
): Promise<KnowledgeDocument | null> {
  if (!env.DATABASE_URL) return null;

  const values: Partial<typeof knowledgeDoc.$inferInsert> = {};
  if (patch.title !== undefined) {
    values.title = patch.title.trim().slice(0, 160);
  }
  if (patch.content !== undefined) values.content = patch.content.trim();
  if (patch.sourceUrl !== undefined) {
    values.sourceUrl = patch.sourceUrl?.trim() || null;
  }
  if (patch.tags !== undefined) values.tags = patch.tags?.trim() || null;
  if (patch.enabled !== undefined) values.enabled = patch.enabled;
  if (patch.visibility !== undefined) {
    values.visibility = patch.visibility === "public" ? "public" : "private";
  }

  if (Object.keys(values).length === 0) {
    return getKnowledgeDoc(env, ownerId, id);
  }

  try {
    const db = getDb(env);
    const [row] = await db
      .update(knowledgeDoc)
      .set(values)
      .where(and(eq(knowledgeDoc.id, id), eq(knowledgeDoc.ownerId, ownerId)))
      .returning();

    return row ? toDocument(row) : null;
  } catch (err) {
    console.error("[knowledge] no se pudo actualizar", err);
    return null;
  }
}

export async function deleteKnowledgeDoc(
  env: ServerEnv,
  ownerId: string,
  id: string,
): Promise<boolean> {
  if (!env.DATABASE_URL) return false;
  try {
    const db = getDb(env);
    const [row] = await db
      .delete(knowledgeDoc)
      .where(and(eq(knowledgeDoc.id, id), eq(knowledgeDoc.ownerId, ownerId)))
      .returning({ id: knowledgeDoc.id });
    return Boolean(row);
  } catch (err) {
    console.error("[knowledge] no se pudo borrar", err);
    return false;
  }
}

/**
 * Recupera los documentos más relevantes para la consulta usando full-text de
 * Postgres en español. Si no hay coincidencias, devuelve los más recientes para
 * que el asistente siga teniendo algo de contexto.
 */
export async function retrieveKnowledge(
  env: ServerEnv,
  ownerId: string,
  query: string,
  limit = 4,
  visibility?: "public" | "private" | "all",
): Promise<RetrievedKnowledge[]> {
  if (!env.DATABASE_URL) return [];
  const cleanedQuery = query.replace(/\s+/g, " ").trim().slice(0, 500);
  if (!cleanedQuery) return [];

  try {
    const db = getDb(env);
    // `websearch_to_tsquery` exige TODOS los términos (AND) y una pregunta larga
    // casi nunca coincide. Construimos una consulta OR con prefijos de los
    // términos significativos: cubre variantes morfológicas ("devolver" /
    // "devoluciones") sin depender del stemmer.
    const terms = [
      ...new Set(
        knowledgeTerms(cleanedQuery, 4)
          .map((term) => term.replace(/[^\p{L}\p{N}]/gu, ""))
          .filter((term) => term.length >= 4)
          .map((term) => `${term.slice(0, 5)}:*`),
      ),
    ].slice(0, 16);

    const tsVector = sql`to_tsvector('spanish', coalesce(${knowledgeDoc.title}, '') || ' ' || coalesce(${knowledgeDoc.content}, ''))`;

    if (terms.length > 0) {
      const tsQuery = sql`to_tsquery('spanish', ${terms.join(" | ")})`;
      const rank = sql<number>`ts_rank(${tsVector}, ${tsQuery})`;

      const rows = await db
        .select({
          id: knowledgeDoc.id,
          title: knowledgeDoc.title,
          content: knowledgeDoc.content,
          score: rank,
        })
        .from(knowledgeDoc)
        .where(
          and(
            eq(knowledgeDoc.ownerId, ownerId),
            eq(knowledgeDoc.enabled, true),
            ...(visibility === "public"
              ? [eq(knowledgeDoc.visibility, "public")]
              : []),
            sql`${tsVector} @@ ${tsQuery}`,
          ),
        )
        .orderBy(desc(rank))
        .limit(Math.min(Math.max(limit, 1), 8));

      if (rows.length > 0) {
        return rows.map((row) => ({
          id: row.id,
          title: row.title,
          excerpt: selectKnowledgeExcerpt(row.content, cleanedQuery),
          score: Number(row.score) || 0,
        }));
      }
    }

    const recent = await db
      .select({
        id: knowledgeDoc.id,
        title: knowledgeDoc.title,
        content: knowledgeDoc.content,
      })
      .from(knowledgeDoc)
      .where(
        and(
          eq(knowledgeDoc.ownerId, ownerId),
          eq(knowledgeDoc.enabled, true),
          ...(visibility === "public"
            ? [eq(knowledgeDoc.visibility, "public")]
            : []),
        ),
      )
      .orderBy(desc(knowledgeDoc.updatedAt))
      .limit(Math.min(limit, 3));

    return recent.map((row) => ({
      id: row.id,
      title: row.title,
      excerpt: selectKnowledgeExcerpt(row.content, cleanedQuery),
      score: 0,
    }));
  } catch (err) {
    console.error("[knowledge] no se pudo recuperar contexto", err);
    return [];
  }
}

export { knowledgeToPrompt };
