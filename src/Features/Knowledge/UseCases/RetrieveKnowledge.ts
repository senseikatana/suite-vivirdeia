import type {
  KnowledgeVisibility,
  RetrievedKnowledge,
} from "../Domain/Knowledge";
import type { KnowledgeRepository } from "../Domain/Ports";

export function retrieveKnowledge(
  deps: { knowledge: KnowledgeRepository },
  ownerId: string,
  query: string,
  limit = 4,
  visibility?: KnowledgeVisibility,
): Promise<RetrievedKnowledge[]> {
  return deps.knowledge.retrieve(ownerId, query, limit, visibility);
}
