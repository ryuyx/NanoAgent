import { tool } from "ai";
import { z } from "zod";
import { retrieveRagContext } from "../rag";
import { getDefaultRagConfig } from "../rag-config";
import { defineTool } from "./tool-definitions";

const RAG_PREVIEW_LENGTH = 200;

function toRagPreviewRecord<T extends { content: string }>(record: T): T {
  return {
    ...record,
    content: record.content.slice(0, RAG_PREVIEW_LENGTH),
  };
}

export const retrieveKnowledge = defineTool(
  "retrieveKnowledge",
  `**Using retrieveKnowledge:**
- Use this tool to search the configured internal knowledge bases
- Use it when the user asks about domain-specific knowledge, internal documentation, operational procedures, or any topic that might be covered by these knowledge bases
- Also use it when you are unsure whether the knowledge base has relevant information — it's better to check than to guess
- CRITICAL: After calling this tool, you MUST cite every piece of information you use from the results with [^n] notation (e.g. [^1], [^2]) at the end of the relevant sentence
- If the tool returns empty results, honestly tell the user you couldn't find the information`,
  ({ dataStream, userMessageId }) =>
    tool({
      description:
        "Search the configured knowledge bases for relevant documents. Use this for domain-specific, internal, or procedural knowledge.",
      inputSchema: z.object({
        query: z
          .string()
          .describe(
            "The search query — use the user's original question or rephrase it for better retrieval. Keep it concise and in the user's language."
          ),
      }),
      execute: async ({ query }) => {
        try {
          const config = getDefaultRagConfig();
          if (!config.enabled) {
            return {
              success: false,
              context: "",
              query,
              resultCount: 0,
              message: "未配置知识库",
            };
          }

          const result = await retrieveRagContext(query, config);

          if (userMessageId) {
            dataStream.write({
              type: "data-rag-retrieval",
              data: {
                userMessageId,
                query: result.meta.query,
                resultCount: result.meta.resultCount,
                reranked: result.meta.reranked,
                // This data part is rendered by the retrieval card and is also
                // persisted with the assistant message. Keep only short
                // previews here; the full context remains in the tool output.
                records: result.meta.records.map(toRagPreviewRecord),
                filteredOutRecords:
                  result.meta.filteredOutRecords.map(toRagPreviewRecord),
                mergedRecords:
                  result.meta.mergedRecords.map(toRagPreviewRecord),
              },
            });
          }

          if (!result.context) {
            return {
              success: true,
              context: "",
              query,
              resultCount: 0,
              message: "No relevant documents found in the knowledge base.",
            };
          }

          const CITATION_INSTRUCTION =
            "When answering, cite the source document number using [^n] at the end of the relevant sentence (e.g. [^1], [^2]). Only cite when you directly use information from the provided context.";

          return {
            success: true,
            context: `${result.context}\n\n${CITATION_INSTRUCTION}`,
            query: result.meta.query,
            resultCount: result.meta.resultCount,
            records: result.meta.records.map((r) => ({
              title: r.title ?? "Untitled",
              content: r.content.slice(0, 500),
              score: r.score,
            })),
          };
        } catch (err) {
          return {
            success: false,
            context: "",
            query,
            resultCount: 0,
            message:
              err instanceof Error
                ? err.message
                : "Knowledge base retrieval failed",
          };
        }
      },
    })
);
