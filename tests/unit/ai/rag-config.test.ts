import assert from "node:assert/strict";
import test from "node:test";

import {
  getDefaultRagConfig,
  parseKnowledgeIds,
} from "../../../lib/ai/rag-config";

test("parseKnowledgeIds trims and drops empty entries", () => {
  assert.deepEqual(parseKnowledgeIds(" a , b ,, "), ["a", "b"]);
});

test("parseKnowledgeIds returns [] for undefined/empty", () => {
  assert.deepEqual(parseKnowledgeIds(undefined), []);
  assert.deepEqual(parseKnowledgeIds("  "), []);
});

test("getDefaultRagConfig is disabled when no ids configured", () => {
  const prev = process.env.RAG_KNOWLEDGE_IDS;
  process.env.RAG_KNOWLEDGE_IDS = "";
  const cfg = getDefaultRagConfig();
  assert.equal(cfg.enabled, false);
  assert.deepEqual(cfg.knowledgeIds, []);
  assert.equal(cfg.knowledgeId, "");
  process.env.RAG_KNOWLEDGE_IDS = prev;
});

test("getDefaultRagConfig is enabled and uses first id when configured", () => {
  const prev = process.env.RAG_KNOWLEDGE_IDS;
  process.env.RAG_KNOWLEDGE_IDS = "dify:abc, iew_sync_x";
  const cfg = getDefaultRagConfig();
  assert.equal(cfg.enabled, true);
  assert.deepEqual(cfg.knowledgeIds, ["dify:abc", "iew_sync_x"]);
  assert.equal(cfg.knowledgeId, "dify:abc");
  process.env.RAG_KNOWLEDGE_IDS = prev;
});
