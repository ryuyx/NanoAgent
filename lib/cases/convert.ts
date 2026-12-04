import type { RagRetrievalInfo } from "@/lib/types";
import type { Case, CaseMessage, CaseMessagePart } from "./types";

interface JsonMessagePart {
  type: string;
  text?: string;
  state?: string;
  data?: unknown;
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

interface JsonMessage {
  role: string;
  parts?: JsonMessagePart[];
}

function convertPart(p: JsonMessagePart): CaseMessagePart | null {
  if (p.type === "text") {
    return {
      type: "text",
      text: p.text?.trim() ?? "",
    };
  }

  if (p.type === "tool-read") {
    return {
      type: "tool-read",
      state: p.state,
      input: p.input
        ? {
            filePath: p.input.filePath,
          }
        : undefined,
      output: p.output
        ? {
            success: p.output.success,
            content: p.output.content,
          }
        : undefined,
    };
  }

  if (p.type === "tool-runShell") {
    return {
      type: "tool-runShell",
      state: p.state,
      input: p.input
        ? {
            command: p.input.command,
          }
        : undefined,
      output: p.output
        ? {
            success: p.output.success,
            output: p.output.output,
          }
        : undefined,
    };
  }

  if (p.type === "tool-retrieveKnowledge") {
    return {
      type: "tool-retrieveKnowledge",
      state: p.state,
      input: p.input
        ? {
            query: p.input.query,
          }
        : undefined,
      output: p.output
        ? {
            success: p.output.success,
            query: p.output.query,
            records: p.output.records,
            resultCount: p.output.resultCount,
          }
        : undefined,
    };
  }

  if (p.type === "tool-executePython") {
    return {
      type: "tool-executePython",
      state: p.state,
      input: p.input
        ? {
            description: p.input.description,
            code: p.input.code,
          }
        : undefined,
      output: p.output
        ? {
            success: p.output.success,
            output: p.output.output,
            code: p.output.code,
            error: p.output.error,
            imageUrls: p.output.imageUrls,
          }
        : undefined,
    };
  }

  if (p.type === "tool-write") {
    return {
      type: "tool-write",
      state: p.state,
      input: p.input
        ? {
            filePath: p.input.filePath,
            content: p.input.content,
            createIfMissing: p.input.createIfMissing,
            allowDocumentationWrite: p.input.allowDocumentationWrite,
          }
        : undefined,
      output: p.output
        ? {
            success: p.output.success,
            bytesWritten: p.output.bytesWritten,
            created: p.output.created,
            overwritten: p.output.overwritten,
            filePath: p.output.filePath,
            error: p.output.error,
          }
        : undefined,
    };
  }

  return null;
}

function partsToContent(parts: CaseMessagePart[]): string {
  const blocks: string[] = [];

  for (const part of parts) {
    if (part.type === "text" && part.text) {
      const t = part.text.trim();
      if (t) blocks.push(t);
    }
  }

  return blocks.join("\n\n");
}

export function convertJsonMessages(messages: JsonMessage[]): CaseMessage[] {
  return messages
    .map((m) => {
      const parts = (m.parts ?? [])
        .map(convertPart)
        .filter((p): p is CaseMessagePart => p !== null);

      return {
        role: m.role as CaseMessage["role"],
        content: partsToContent(parts),
        parts,
      };
    })
    .filter((m) => m.parts.length > 0);
}

export function convertJsonToCase(
  raw: JsonMessage[],
  overrides: Partial<Case>
): Case {
  let ragInfo: RagRetrievalInfo | undefined;

  for (const m of raw) {
    if (!m.parts) continue;
    const dataPart = m.parts.find(
      (p) => p.type === "data-rag-retrieval"
    );
    if (dataPart) {
      const rawData = (dataPart as { data?: Partial<RagRetrievalInfo> }).data;
      if (rawData) {
        ragInfo = {
          userMessageId: rawData.userMessageId ?? "",
          query: rawData.query ?? "",
          resultCount: rawData.resultCount ?? 0,
          reranked: rawData.reranked ?? false,
          records: (rawData.records as RagRetrievalInfo["records"]) ?? [],
          filteredOutRecords:
            (rawData.filteredOutRecords as RagRetrievalInfo["records"]) ?? [],
          mergedRecords:
            (rawData.mergedRecords as RagRetrievalInfo["records"]),
          webResults:
            (rawData.webResults as RagRetrievalInfo["webResults"]),
        };
      }
      break;
    }
  }

  return {
    code: overrides.code ?? "imported-case",
    title: overrides.title ?? "导入案例",
    description: overrides.description ?? "",
    category: overrides.category ?? "其他",
    tags: overrides.tags ?? [],
    messages: convertJsonMessages(raw),
    createdAt: overrides.createdAt ?? new Date().toISOString().slice(0, 10),
    ragInfo,
  };
}
