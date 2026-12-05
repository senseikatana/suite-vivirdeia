import type { ServerEnv } from "@/Platform/Env/Env";
import { createKnowledgeRepository } from "./Adapters/Persistence/DrizzleKnowledgeRepository";
import type {
  KnowledgeDocument,
  KnowledgeInput,
  KnowledgePatch,
  KnowledgeSummary,
  KnowledgeVisibility,
  RetrievedKnowledge,
} from "./Domain/Knowledge";
import { createKnowledgeDoc } from "./UseCases/CreateKnowledgeDoc";
import { deleteKnowledgeDoc } from "./UseCases/DeleteKnowledgeDoc";
import { getKnowledgeDoc } from "./UseCases/GetKnowledgeDoc";
import { listKnowledgeDocs } from "./UseCases/ListKnowledgeDocs";
import { retrieveKnowledge } from "./UseCases/RetrieveKnowledge";
import { updateKnowledgeDoc } from "./UseCases/UpdateKnowledgeDoc";

export type {
  KnowledgeDocument,
  KnowledgeInput,
  KnowledgePatch,
  KnowledgeSummary,
  KnowledgeVisibility,
  RetrievedKnowledge,
};
export { knowledgeToPrompt } from "./Domain/Text";

/**
 * Composition root de `Knowledge`.
 *
 * Mantiene las firmas que consumen las rutas, pero los casos de uso reciben
 * el puerto `KnowledgeRepository` y se prueban con dobles.
 */
function deps(env: ServerEnv) {
  return { knowledge: createKnowledgeRepository(env) };
}

export function listKnowledge(
  env: ServerEnv,
  ownerId: string,
): Promise<KnowledgeSummary[]> {
  return listKnowledgeDocs(deps(env), ownerId);
}

export function getKnowledge(
  env: ServerEnv,
  ownerId: string,
  id: string,
): Promise<KnowledgeDocument | null> {
  return getKnowledgeDoc(deps(env), ownerId, id);
}

export function createKnowledge(
  env: ServerEnv,
  ownerId: string,
  input: KnowledgeInput,
): Promise<KnowledgeDocument | null> {
  return createKnowledgeDoc(deps(env), ownerId, input);
}

export function updateKnowledge(
  env: ServerEnv,
  ownerId: string,
  id: string,
  patch: KnowledgePatch,
): Promise<KnowledgeDocument | null> {
  return updateKnowledgeDoc(deps(env), ownerId, id, patch);
}

export function deleteKnowledge(
  env: ServerEnv,
  ownerId: string,
  id: string,
): Promise<boolean> {
  return deleteKnowledgeDoc(deps(env), ownerId, id);
}

export function retrieveKnowledgeFor(
  env: ServerEnv,
  ownerId: string,
  query: string,
  limit = 4,
  visibility?: KnowledgeVisibility,
): Promise<RetrievedKnowledge[]> {
  return retrieveKnowledge(deps(env), ownerId, query, limit, visibility);
}
