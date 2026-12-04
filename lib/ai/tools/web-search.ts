import { tavily } from "@tavily/core";
import { tool } from "ai";
import { z } from "zod";
import { defineTool } from "./tool-definitions";

async function rerankWebResults(
  query: string,
  results: Array<{
    title: string;
    url: string;
    content: string;
    score: number;
  }>,
  topK: number,
  threshold: number
) {
  if (results.length === 0) return [];

  const rerankerBaseUrl =
    process.env.RERANKER_BASE_URL || "http://localhost:8001";
  const rerankerApiKey = process.env.RERANKER_API_KEY || "";
  const rerankerModel = process.env.RERANKER_MODEL || "bge-reranker-v2-m3";

  try {
    const response = await fetch(`${rerankerBaseUrl}/rerank`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(rerankerApiKey && { Authorization: `Bearer ${rerankerApiKey}` }),
      },
      body: JSON.stringify({
        model: rerankerModel,
        query,
        documents: results.map((r) => `${r.title}\n${r.content}`),
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) return results.slice(0, topK);

    const data = (await response.json()) as {
      results?: { index: number; relevance_score: number }[];
      data?: { index: number; relevance_score: number }[];
    };
    const rerankResults = data.results ?? data.data ?? [];

    if (rerankResults.length === 0) return results.slice(0, topK);

    const sorted = [...rerankResults]
      .sort((a, b) => b.relevance_score - a.relevance_score)
      .filter((r) => r.relevance_score >= threshold)
      .slice(0, topK);

    return sorted.map((r) => {
      const original = results[r.index];
      return { ...original, score: r.relevance_score };
    });
  } catch {
    return results.slice(0, topK);
  }
}

export const searchWeb = defineTool(
  "webSearch",
  `**Using webSearch:**
- Use this tool ONLY when one of these scenarios is met:
  1. **Real-time/latest information**: News, stock prices, sports results, product releases, weather — anything time-sensitive
  2. **Fact-checking**: Verify specific facts, data, or claims the user mentions
  3. **Knowledge gaps**: Events or knowledge beyond training data cutoff (early 2025)
  4. **First-hand sources**: Official docs, paper PDFs, policy documents
  5. **Financial/economic data**: Only as a fallback when the data source tool cannot cover it
- **When NOT to search**: Pure logic/reasoning, math calculations, code writing, or general common knowledge (e.g. "boiling point of water") — answer directly instead
- Query rules: 1–6 words, concise, match user's language (Chinese for Chinese, English for English), always include the current year **2026** when relevant
- Always cite the source URLs in your response after receiving results`,
  ({ session }) =>
    tool({
      description:
        "Search the internet for current information. Only use when: (1) real-time/latest info needed, (2) fact-checking claims, (3) knowledge beyond cutoff, (4) first-hand sources, (5) financial data fallback. Do NOT use for logic, math, code, or general common knowledge.",
      inputSchema: z.object({
        query: z
          .string()
          .describe(
            "The search query (1-6 words, concise, in the user's language, include 2026 for recent info)"
          ),
      }),
      execute: async ({ query }, { abortSignal }) => {
        const apiKey = process.env.TAVILY_API_KEY;

        if (!apiKey) {
          return {
            success: false,
            results: [],
            summary: "",
            error: "Web search is not configured (TAVILY_API_KEY is missing)",
          };
        }

        const client = tavily({ apiKey });

        const response = await client.search(query, {
          searchDepth: "advanced",
          includeAnswer: true,
          maxResults: 5,
          includeRawContent: false,
        });

        const results = response.results ?? [];

        if (results.length === 0) {
          return {
            success: true,
            results: [],
            summary: "",
            error: "No results found for the query",
          };
        }

        const formattedResults = results.map((r) => ({
          title: r.title,
          url: r.url,
          content: r.content,
          score: r.score,
        }));

        const reranked = await rerankWebResults(
          query,
          formattedResults,
          3,
          0.5
        );

        return {
          success: true,
          results: reranked.map((r) => ({
            title: r.title,
            url: r.url,
            content: r.content,
          })),
          summary: response.answer ?? "",
          error: null,
        };
      },
    })
);
