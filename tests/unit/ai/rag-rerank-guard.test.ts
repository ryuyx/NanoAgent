import assert from "node:assert/strict";
import test from "node:test";

// `rag.ts` reads RERANKER_BASE_URL at call time, so a top-level import is safe.
import { __test_rerankRecords } from "../../../lib/ai/rag";

test("rerankRecords returns records unchanged when reranker url is empty", async () => {
  const prev = process.env.RERANKER_BASE_URL;
  process.env.RERANKER_BASE_URL = "";

  const records = [
    { content: "a", score: 0.9 },
    { content: "b", score: 0.5 },
  ];

  const out = await __test_rerankRecords("q", records, 0.1);

  assert.deepEqual(out.passed, records);
  assert.deepEqual(out.filteredOut, []);

  process.env.RERANKER_BASE_URL = prev === undefined ? "" : prev;
});
