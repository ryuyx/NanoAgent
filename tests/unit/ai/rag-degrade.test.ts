import assert from "node:assert/strict";
import test from "node:test";

test("retrieveRagContext returns empty when no backend is configured", async () => {
  const saved = {
    RAG_BASE_URL: process.env.RAG_BASE_URL,
    DIFY_BASE_URL: process.env.DIFY_BASE_URL,
    DIFY_API_KEY: process.env.DIFY_API_KEY,
  };
  process.env.RAG_BASE_URL = "";
  process.env.DIFY_BASE_URL = "";
  process.env.DIFY_API_KEY = "";
  const { retrieveRagContext } = await import("../../../lib/ai/rag");
  try {
    const out = await retrieveRagContext("q", {
      enabled: true,
      knowledgeId: "",
      knowledgeIds: ["iew_sync_x"],
      topK: 5,
      scoreThreshold: 0.3,
      rerankEnabled: false,
      rerankThreshold: 0.1,
    });
    assert.equal(out.context, "");
    assert.equal(out.meta.resultCount, 0);
  } finally {
    process.env.RAG_BASE_URL = saved.RAG_BASE_URL ?? "";
    process.env.DIFY_BASE_URL = saved.DIFY_BASE_URL ?? "";
    process.env.DIFY_API_KEY = saved.DIFY_API_KEY ?? "";
  }
});
