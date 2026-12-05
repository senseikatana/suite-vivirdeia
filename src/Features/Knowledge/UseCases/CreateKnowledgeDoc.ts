import type { KnowledgeDocument, KnowledgeInput } from "../Domain/Knowledge";
import type { KnowledgeRepository } from "../Domain/Ports";

export function createKnowledgeDoc(
  deps: { knowledge: KnowledgeRepository },
  ownerId: string,
  input: KnowledgeInput,
): Promise<KnowledgeDocument | null> {
  return deps.knowledge.create(ownerId, input);
}
