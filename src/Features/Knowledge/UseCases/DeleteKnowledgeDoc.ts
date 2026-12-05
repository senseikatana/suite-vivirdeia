import type { KnowledgeRepository } from "../Domain/Ports";

export function deleteKnowledgeDoc(
  deps: { knowledge: KnowledgeRepository },
  ownerId: string,
  id: string,
): Promise<boolean> {
  return deps.knowledge.remove(ownerId, id);
}
