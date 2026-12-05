import type { KnowledgeDocument, KnowledgePatch } from "../Domain/Knowledge";
import type { KnowledgeRepository } from "../Domain/Ports";

export function updateKnowledgeDoc(
  deps: { knowledge: KnowledgeRepository },
  ownerId: string,
  id: string,
  patch: KnowledgePatch,
): Promise<KnowledgeDocument | null> {
  return deps.knowledge.update(ownerId, id, patch);
}
