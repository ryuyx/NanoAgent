import type { InferUITool, UIMessage } from "ai";
import { z } from "zod";
import type { ArtifactKind } from "@/components/chat/artifact";
import type { Suggestion } from "@/lib/db/schema";
import type { executePython } from "./ai/tools/execute-python";

export const messageMetadataSchema = z.object({
  createdAt: z.string(),
});

export type MessageMetadata = z.infer<typeof messageMetadataSchema>;

type ToolMap = {
  [K in (typeof ALL_REGISTRATIONS)[number]["name"]]: InferUITool<
    ReturnType<
      Extract<(typeof ALL_REGISTRATIONS)[number], { name: K }>["factory"]
    >
  >;
};

declare const ALL_REGISTRATIONS: readonly [
  typeof executePython,
];

export type ChatTools = ToolMap;

export type RagRecord = {
  title?: string;
  content: string;
  score: number;
  metadata?: Record<string, unknown>;
};

export type WebSearchRecord = {
  title: string;
  url: string;
  content: string;
  score: number;
};

export type RagRetrievalInfo = {
  userMessageId: string;
  query: string;
  resultCount: number;
  reranked: boolean;
  records: RagRecord[];
  filteredOutRecords: RagRecord[];
  mergedRecords?: RagRecord[];
  webResults?: WebSearchRecord[];
};

export type LlmRetryStatus = {
  /** 当前是第几次尝试（从 1 开始）。 */
  attempt: number;
  /** 总尝试次数。 */
  maxAttempts: number;
  /** 本次退避等待毫秒数。 */
  waitMs: number;
};

export type CustomUIDataTypes = {
  textDelta: string;
  imageDelta: string;
  sheetDelta: string;
  codeDelta: string;
  appendMessage: string;
  id: string;
  title: string;
  kind: ArtifactKind;
  clear: null;
  finish: null;
  "chat-title": string;
  "rag-retrieval": RagRetrievalInfo;
  "llm-retry": LlmRetryStatus;
  suggestion: Suggestion;
};

export type ChatMessage = UIMessage<
  MessageMetadata,
  CustomUIDataTypes,
  ChatTools
>;

export type FilePreview = {
  columns: string[];
  rows: Record<string, unknown>[];
  totalRows?: number;
};

export type Attachment = {
  name: string;
  url: string;
  contentType: string;
  preview?: FilePreview;
};

export type RagConfig = {
  enabled: boolean;
  /** Single knowledge base ID (legacy, kept for backward compat) */
  knowledgeId: string;
  /** Multiple knowledge base IDs */
  knowledgeIds: string[];
  topK: number;
  scoreThreshold: number;
  rerankEnabled: boolean;
  rerankThreshold: number;
};
