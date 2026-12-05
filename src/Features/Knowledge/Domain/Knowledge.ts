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

export type KnowledgeVisibility = "public" | "private" | "all";
