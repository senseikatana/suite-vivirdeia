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
import { knowledgeToPrompt } from "./Domain/Text";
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

/**
 * Facade singleton de `Knowledge`.
 *
 * Métodos arrow para conservar `this`. El repositorio se construye por llamada
 * a partir del `env`; no hay estado mutable compartido.
 */
export class KnowledgeFacade {
  static readonly instance = new KnowledgeFacade();

  private repository = (env: ServerEnv) => createKnowledgeRepository(env);

  private deps = (env: ServerEnv) => ({
    knowledge: this.repository(env),
  });

  list = (env: ServerEnv, ownerId: string): Promise<KnowledgeSummary[]> =>
    listKnowledgeDocs(this.deps(env), ownerId);

  get = (
    env: ServerEnv,
    ownerId: string,
    id: string,
  ): Promise<KnowledgeDocument | null> =>
    getKnowledgeDoc(this.deps(env), ownerId, id);

  create = (
    env: ServerEnv,
    ownerId: string,
    input: KnowledgeInput,
  ): Promise<KnowledgeDocument | null> =>
    createKnowledgeDoc(this.deps(env), ownerId, input);

  update = (
    env: ServerEnv,
    ownerId: string,
    id: string,
    patch: KnowledgePatch,
  ): Promise<KnowledgeDocument | null> =>
    updateKnowledgeDoc(this.deps(env), ownerId, id, patch);

  remove = (env: ServerEnv, ownerId: string, id: string): Promise<boolean> =>
    deleteKnowledgeDoc(this.deps(env), ownerId, id);

  retrieve = (
    env: ServerEnv,
    ownerId: string,
    query: string,
    limit = 4,
    visibility?: KnowledgeVisibility,
  ): Promise<RetrievedKnowledge[]> =>
    retrieveKnowledge(this.deps(env), ownerId, query, limit, visibility);

  toPrompt = (documents: RetrievedKnowledge[]) => knowledgeToPrompt(documents);
}

export const knowledge = KnowledgeFacade.instance;
