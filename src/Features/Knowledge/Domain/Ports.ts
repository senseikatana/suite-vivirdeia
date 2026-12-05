import type {
  KnowledgeDocument,
  KnowledgeInput,
  KnowledgePatch,
  KnowledgeSummary,
  KnowledgeVisibility,
  RetrievedKnowledge,
} from "./Knowledge";

/**
 * Puerto de persistencia y búsqueda de la base de conocimiento.
 *
 * La implementación real usa Drizzle + full-text de Postgres; los casos de
 * uso se prueban con un doble en memoria.
 */
export interface KnowledgeRepository {
  list(ownerId: string): Promise<KnowledgeSummary[]>;
  get(ownerId: string, id: string): Promise<KnowledgeDocument | null>;
  create(
    ownerId: string,
    input: KnowledgeInput,
  ): Promise<KnowledgeDocument | null>;
  update(
    ownerId: string,
    id: string,
    patch: KnowledgePatch,
  ): Promise<KnowledgeDocument | null>;
  remove(ownerId: string, id: string): Promise<boolean>;
  retrieve(
    ownerId: string,
    query: string,
    limit?: number,
    visibility?: KnowledgeVisibility,
  ): Promise<RetrievedKnowledge[]>;
}
