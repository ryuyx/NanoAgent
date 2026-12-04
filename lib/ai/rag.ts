import type { RagConfig } from "@/lib/types";

const DIFY_BASE_URL = process.env.DIFY_BASE_URL ?? "";
const DIFY_API_KEY = process.env.DIFY_API_KEY ?? "";

const RERANKER_API_KEY = process.env.RERANKER_API_KEY ?? "";

const RERANKER_MODEL = "bge-reranker-v2-m3";

const DIFY_ID_PREFIX = "dify:";

function isDifyKnowledgeId(id: string): boolean {
  return id.startsWith(DIFY_ID_PREFIX);
}

function getDifyDatasetId(id: string): string {
  return id.slice(DIFY_ID_PREFIX.length);
}

type DifyRecord = {
  score: number;
  title?: string;
  content: string;
  metadata?: Record<string, unknown>;
};

async function retrieveFromDify(
  datasetId: string,
  query: string,
  topK: number,
  scoreThreshold: number
): Promise<DifyRecord[]> {
  if (!DIFY_BASE_URL || !DIFY_API_KEY) {
    const missing = [
      !DIFY_BASE_URL && "DIFY_BASE_URL",
      !DIFY_API_KEY && "DIFY_API_KEY",
    ]
      .filter(Boolean)
      .join(", ");
    throw new Error(`Dify env vars not configured: ${missing}`);
  }

  const body: Record<string, unknown> = {
    query,
  };

  if (topK !== undefined || scoreThreshold !== undefined) {
    body.retrieval_model = {
      search_method: "hybrid_search",
      reranking_enable: true,
      reranking_mode: "reranking_model",
      top_k: topK,
      score_threshold_enabled: scoreThreshold > 0,
      score_threshold: scoreThreshold || undefined,
    };
  }

  const response = await fetch(
    `${DIFY_BASE_URL}/datasets/${datasetId}/retrieve`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${DIFY_API_KEY}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    }
  );

  if (!response.ok) {
    throw new Error(`Dify retrieval failed: ${response.status}`);
  }

  const data = (await response.json()) as {
    records?: Array<{
      segment: {
        id?: string;
        content: string;
        document?: { id?: string; name?: string };
      };
      score: number;
      files?: Array<{
        id: string;
        name: string;
        size: number;
        extension: string;
        mime_type: string;
        source_url?: string;
      }>;
    }>;
  };

  return (data.records ?? []).map((r) => ({
    content: r.segment.content,
    title: r.segment.document?.name,
    score: r.score,
    metadata: {
      _knowledgeId: `dify:${datasetId}`,
      _difyDatasetId: datasetId,
      _difyDocumentId: r.segment.document?.id,
      _difyDocumentName: r.segment.document?.name,
      _difySegmentId: r.segment.id,
      _difySourceUrl: r.files?.[0]?.source_url,
    },
  }));
}

type RetrievalRecord = {
  content: string;
  score: number;
  title?: string;
  metadata?: Record<string, unknown>;
};

type RerankResult = {
  index: number;
  relevance_score: number;
};

type RerankResponse = {
  // Cohere / some OpenAI-compatible providers
  results?: RerankResult[];
  // Other OpenAI-compatible providers (e.g. NewAPI gateway)
  data?: RerankResult[];
};

type RerankOutput = {
  passed: RetrievalRecord[];
  filteredOut: RetrievalRecord[];
};

async function rerankRecords(
  query: string,
  records: RetrievalRecord[],
  threshold: number
): Promise<RerankOutput> {
  const fallback: RerankOutput = { passed: records, filteredOut: [] };

  if (records.length === 0) {
    return fallback;
  }

  // Read at call time so the guard works even when the env var is unset.
  const base = process.env.RERANKER_BASE_URL ?? "";
  if (!base) {
    // No reranker configured: return records in their original order, no filtering.
    return fallback;
  }

  const response = await fetch(`${base}/rerank`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${RERANKER_API_KEY}`,
    },
    body: JSON.stringify({
      model: RERANKER_MODEL,
      query,
      documents: records.map((r) => r.content),
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    // Fall back to original order on rerank failure
    return fallback;
  }

  const data = (await response.json()) as RerankResponse;
  // Handle both response shapes: { results: [...] } and { data: [...] }
  const results = data.results ?? data.data ?? [];

  if (results.length === 0) {
    return fallback;
  }

  const sorted = [...results].sort(
    (a, b) => b.relevance_score - a.relevance_score
  );

  const passed: RetrievalRecord[] = [];
  const filteredOut: RetrievalRecord[] = [];

  for (const r of sorted) {
    const record = records[r.index];
    if (!record) {
      continue;
    }
    const scored = { ...record, score: r.relevance_score };
    if (r.relevance_score >= threshold) {
      passed.push(scored);
    } else {
      filteredOut.push(scored);
    }
  }

  return { passed, filteredOut };
}

// Test-only alias; internal callers keep using `rerankRecords`.
export const __test_rerankRecords = rerankRecords;

type RetrievalResponse = {
  records: RetrievalRecord[];
};

type RagRecord = { title?: string; content: string; score: number };

export type RagRetrievalMeta = {
  query: string;
  resultCount: number;
  reranked: boolean;
  records: RagRecord[];
  filteredOutRecords: RagRecord[];
  /** Merged per-file records in the same order as the [N] citation numbers sent to the AI. */
  mergedRecords: Array<{
    title?: string;
    content: string;
    score: number;
    metadata?: Record<string, unknown>;
  }>;
};

export type RagResult = {
  context: string;
  meta: RagRetrievalMeta;
};

function getEffectiveKnowledgeIds(config: RagConfig): string[] {
  if (config.knowledgeIds && config.knowledgeIds.length > 0) {
    return config.knowledgeIds.filter((id) => id.trim().length > 0);
  }
  if (config.knowledgeId.trim()) {
    return [config.knowledgeId];
  }
  return [];
}

export async function retrieveRagContext(
  query: string,
  config: RagConfig
): Promise<RagResult> {
  const empty: RagResult = {
    context: "",
    meta: {
      query,
      resultCount: 0,
      reranked: false,
      records: [],
      filteredOutRecords: [],
      mergedRecords: [],
    },
  };

  const knowledgeIds = getEffectiveKnowledgeIds(config);
  if (!config.enabled || knowledgeIds.length === 0) {
    return empty;
  }

  const hasLegacy = Boolean((process.env.RAG_BASE_URL ?? "").trim());
  const hasDify = Boolean(
    (process.env.DIFY_BASE_URL ?? "").trim() &&
      (process.env.DIFY_API_KEY ?? "").trim()
  );
  const needsLegacy = knowledgeIds.some((id) => !isDifyKnowledgeId(id));
  const needsDify = knowledgeIds.some((id) => isDifyKnowledgeId(id));
  if ((needsLegacy && !hasLegacy) || (needsDify && !hasDify)) {
    // Missing backend: degrade to empty instead of throwing / fetching a bad URL.
    return empty;
  }

  const legacyBase = process.env.RAG_BASE_URL ?? "";

  const allRecords: RetrievalRecord[] = [];

  for (const knowledgeId of knowledgeIds) {
    if (isDifyKnowledgeId(knowledgeId)) {
      const datasetId = getDifyDatasetId(knowledgeId);
      const difyRecords = await retrieveFromDify(
        datasetId,
        query,
        config.topK,
        config.scoreThreshold
      );
      allRecords.push(...difyRecords);
    } else {
      const response = await fetch(`${legacyBase}/retrieval`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          knowledge_id: knowledgeId,
          query,
          retrieval_setting: {
            top_k: config.topK,
            score_threshold: config.scoreThreshold,
          },
        }),
        signal: AbortSignal.timeout(10_000),
      });

      if (!response.ok) {
        throw new Error(
          `RAG retrieval failed for ${knowledgeId}: ${response.status}`
        );
      }

      const data = (await response.json()) as RetrievalResponse;
      const records = data.records ?? [];
      allRecords.push(
        ...records.map((r) => ({
          ...r,
          metadata: { ...r.metadata, _knowledgeId: knowledgeId },
        }))
      );
    }
  }

  if (allRecords.length === 0) {
    return empty;
  }

  // Sort by score descending, take top N across all knowledge bases
  allRecords.sort((a, b) => b.score - a.score);
  const topRecords = allRecords.slice(0, config.topK);

  let reranked = false;
  let records = topRecords;
  let filteredOutRecords: RetrievalRecord[] = [];
  if (config.rerankEnabled && process.env.RERANKER_BASE_URL) {
    const output = await rerankRecords(
      query,
      topRecords,
      config.rerankThreshold
    );
    reranked = true;
    records = output.passed;
    filteredOutRecords = output.filteredOut;
  }

  const fileMap = new Map<
    string,
    {
      title: string;
      contents: string[];
      maxScore: number;
      metadata?: Record<string, unknown>;
    }
  >();
  for (const r of records) {
    const key = r.title ?? "__no_title__";
    if (!fileMap.has(key)) {
      fileMap.set(key, {
        title: r.title ?? "",
        contents: [],
        maxScore: 0,
        metadata: r.metadata,
      });
    }
    const entry = fileMap.get(key);
    if (!entry) {
      continue;
    }
    entry.contents.push(r.content);
    entry.maxScore = Math.max(entry.maxScore, r.score);
  }

  const mergedRecords = Array.from(fileMap.values()).sort(
    (a, b) => b.maxScore - a.maxScore
  );

  const chunks = mergedRecords
    .map((file, i) => {
      const title = file.title ? ` [${file.title}]` : "";
      return `[${i + 1}]${title}\n${file.contents.join("\n\n")}`;
    })
    .join("\n\n");

  const toRecord = (r: RetrievalRecord) => ({
    title: r.title,
    content: r.content,
    score: r.score,
    metadata: r.metadata,
  });

  return {
    context:
      records.length > 0
        ? `The following context was retrieved from the knowledge base and is relevant to the user's query. Use it to inform your answer:\n\n${chunks}`
        : "",
    meta: {
      query,
      resultCount: allRecords.length,
      reranked,
      records: records.map(toRecord),
      filteredOutRecords: filteredOutRecords.map(toRecord),
      mergedRecords: mergedRecords.map((f) => ({
        title: f.title || undefined,
        content: f.contents.join("\n\n"),
        score: f.maxScore,
        metadata: f.metadata,
      })),
    },
  };
}
