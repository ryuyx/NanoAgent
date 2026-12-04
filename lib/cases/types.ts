import type { RagRetrievalInfo } from "@/lib/types";

export interface CaseMessage {
  role: "user" | "assistant";
  content: string;
  parts?: CaseMessagePart[];
}

export interface CaseMessagePart {
  type:
    | "text"
    | "tool-read"
    | "tool-runShell"
    | "tool-retrieveKnowledge"
    | "tool-executePython"
    | "tool-write"
    | "tool-file";
  /** Only for type="text" */
  text?: string;
  /** Only for type="tool-file" — an uploaded attachment (e.g. an image) */
  name?: string;
  mediaType?: string;
  url?: string;
  /** Only for tool types */
  state?: string;
  input?: {
    filePath?: string;
    command?: string;
    description?: string;
    query?: string;
    code?: string;
    content?: string;
    createIfMissing?: boolean;
    allowDocumentationWrite?: boolean;
  };
  output?: {
    content?: string;
    output?: string;
    success?: boolean;
    query?: string;
    records?: unknown[];
    resultCount?: number;
    code?: string;
    error?: string;
    imageUrls?: string[];
    bytesWritten?: number;
    created?: boolean;
    overwritten?: boolean;
    filePath?: string;
  };
}

export interface Case {
  code: string;
  title: string;
  description: string;
  category: string;
  tags: string[];
  messages: CaseMessage[];
  createdAt: string;
  /** RAG retrieval info extracted from data-rag-retrieval parts */
  ragInfo?: RagRetrievalInfo;
  /** Source chat session id — used to link (not copy) workspace files */
  chatId?: string;
  /** Case-owned workspace container id (e.g. `__case_5`), if it has one */
  workspaceId?: string;
}
