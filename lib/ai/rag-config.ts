import type { RagConfig } from "@/lib/types";

/** Parse a comma-separated knowledge-id list from env; trim and drop blanks. */
export function parseKnowledgeIds(raw: string | undefined): string[] {
  if (!raw) {
    return [];
  }
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** Default retrieval config derived from RAG_KNOWLEDGE_IDS. Disabled when unset. */
export function getDefaultRagConfig(): RagConfig {
  const knowledgeIds = parseKnowledgeIds(process.env.RAG_KNOWLEDGE_IDS);
  return {
    enabled: knowledgeIds.length > 0,
    knowledgeId: knowledgeIds[0] ?? "",
    knowledgeIds,
    topK: 20,
    scoreThreshold: 0.4,
    rerankEnabled: true,
    rerankThreshold: 0.1,
  };
}
