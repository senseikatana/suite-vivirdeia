import type { KnowledgeSummary } from "../Domain/Knowledge";
import type { KnowledgeRepository } from "../Domain/Ports";

export function listKnowledgeDocs(
  deps: { knowledge: KnowledgeRepository },
  ownerId: string,
): Promise<KnowledgeSummary[]> {
  return deps.knowledge.list(ownerId);
}
