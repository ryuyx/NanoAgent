import "server-only";

import type { DBMessage } from "@/lib/db/schema";
import type { CaseMessage, CaseMessagePart } from "./types";

// Convert raw chat messages (as persisted in idp_ai_message_v2, in the AI SDK
// UIMessagePart format) into the sanitized CaseMessage[] shape rendered by the
// case player. Tool invocations are folded from their `type: "tool-invocation"`
// form into the case-specific `tool-read` / `tool-runShell` etc. types.

interface AnyPart {
  type?: string;
  text?: string;
  toolName?: string;
  state?: string;
  input?: Record<string, unknown>;
  output?: Record<string, unknown>;
  filename?: string;
  mediaType?: string;
  url?: string;
}

const TOOL_PART_TYPE: Record<string, CaseMessagePart["type"]> = {
  read: "tool-read",
  runShell: "tool-runShell",
  retrieveKnowledge: "tool-retrieveKnowledge",
  executePython: "tool-executePython",
  write: "tool-write",
  edit: "tool-write",
  webSearch: "tool-runShell",
  skill: "tool-runShell",
  question: "tool-runShell",
};

function convertToolPart(part: AnyPart): CaseMessagePart | null {
  const toolName = part.toolName ?? "";
  const targetType = TOOL_PART_TYPE[toolName];
  if (!targetType) {
    return null;
  }

  const input = part.input ?? {};
  const output = part.output ?? {};

  const base: CaseMessagePart = {
    type: targetType,
    state: part.state,
  };

  switch (targetType) {
    case "tool-read":
      return {
        ...base,
        input: { filePath: input.filePath as string | undefined },
        output: {
          success: output.success as boolean | undefined,
          content: output.content as string | undefined,
        },
      };
    case "tool-runShell":
      return {
        ...base,
        input: { command: input.command as string | undefined },
        output: {
          success: output.success as boolean | undefined,
          output: output.output as string | undefined,
        },
      };
    case "tool-retrieveKnowledge":
      return {
        ...base,
        input: { query: input.query as string | undefined },
        output: {
          success: output.success as boolean | undefined,
          query: output.query as string | undefined,
          records: output.records as unknown[] | undefined,
          resultCount: output.resultCount as number | undefined,
        },
      };
    case "tool-executePython":
      return {
        ...base,
        input: {
          description: input.description as string | undefined,
          code: input.code as string | undefined,
        },
        output: {
          success: output.success as boolean | undefined,
          output: output.output as string | undefined,
          code: output.code as string | undefined,
          error: output.error as string | undefined,
          imageUrls: output.imageUrls as string[] | undefined,
        },
      };
    case "tool-write":
      return {
        ...base,
        input: {
          filePath: input.filePath as string | undefined,
          content: input.content as string | undefined,
          createIfMissing: input.createIfMissing as boolean | undefined,
          allowDocumentationWrite: input.allowDocumentationWrite as
            | boolean
            | undefined,
        },
        output: {
          success: output.success as boolean | undefined,
          bytesWritten: output.bytesWritten as number | undefined,
          created: output.created as boolean | undefined,
          overwritten: output.overwritten as boolean | undefined,
          filePath: output.filePath as string | undefined,
          error: output.error as string | undefined,
        },
      };
    default:
      return null;
  }
}

function partsToContent(parts: CaseMessagePart[]): string {
  const blocks: string[] = [];
  for (const part of parts) {
    if (part.type === "text" && part.text) {
      const t = part.text.trim();
      if (t && !t.startsWith("[File:")) {
        blocks.push(t);
      }
    }
  }
  return blocks.join("\n\n");
}

export function convertDbMessagesToCaseMessages(
  dbMessages: DBMessage[]
): CaseMessage[] {
  const result: CaseMessage[] = [];

  for (const dbMsg of dbMessages) {
    const parts: CaseMessagePart[] = [];
    for (const raw of (dbMsg.parts as AnyPart[]) ?? []) {
      if (raw.type === "text" && raw.text) {
        parts.push({ type: "text", text: raw.text });
      } else if (raw.type === "file" && raw.filename) {
        // Preserve uploaded attachments (e.g. images) so the case renders them
        // exactly like the chat did. The url is resolved to the case workspace
        // later at render time.
        parts.push({
          type: "tool-file",
          name: raw.filename,
          mediaType: raw.mediaType,
          url: raw.url,
        });
      } else if (raw.type === "tool-invocation") {
        const converted = convertToolPart(raw);
        if (converted) {
          parts.push(converted);
        }
      }
    }

    if (parts.length === 0 || dbMsg.role === "system") {
      continue;
    }

    result.push({
      role: dbMsg.role as CaseMessage["role"],
      content: partsToContent(parts),
      parts,
    });
  }

  return result;
}
