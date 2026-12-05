import type { KnowledgeDocument } from "../Domain/Knowledge";
import type { KnowledgeRepository } from "../Domain/Ports";

export function getKnowledgeDoc(
  deps: { knowledge: KnowledgeRepository },
  ownerId: string,
  id: string,
): Promise<KnowledgeDocument | null> {
  return deps.knowledge.get(ownerId, id);
}
