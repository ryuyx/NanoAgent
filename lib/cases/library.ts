import "server-only";

import { getCaseById, listCaseLibrary } from "@/lib/db/queries";
import type { CaseLib } from "@/lib/db/schema";
import type { RagRetrievalInfo } from "@/lib/types";
import { cases as staticCases } from "./data";
import type { Case, CaseMessage } from "./types";
import { caseWorkspaceContainer } from "./workspace";

// Reconstruct a best-effort RagRetrievalInfo from the first
// tool-retrieveKnowledge part, so citations / RAG cards render on dynamic cases.
function extractRagInfoFromMessages(
  messages: CaseMessage[]
): RagRetrievalInfo | undefined {
  for (const message of messages) {
    for (const part of message.parts ?? []) {
      if (part.type !== "tool-retrieveKnowledge") {
        continue;
      }
      const records = (
        Array.isArray(part.output?.records) ? part.output?.records : []
      ) as RagRetrievalInfo["records"];
      return {
        userMessageId: "",
        query: part.input?.query ?? "",
        resultCount: part.output?.resultCount ?? records.length,
        reranked: false,
        records,
        filteredOutRecords: [],
      };
    }
  }
  return undefined;
}

function caseLibToCase(row: CaseLib): Case {
  const messages = (row.messages ?? []) as CaseMessage[];
  return {
    // Use the auto-incrementing integer id as the URL slug for dynamic cases.
    code: String(row.id),
    title: row.title,
    description: row.description ?? "",
    category: row.category,
    tags: (row.tags as string[]) ?? [],
    messages,
    createdAt:
      row.createdAt instanceof Date
        ? row.createdAt.toISOString().slice(0, 10)
        : String(row.createdAt).slice(0, 10),
    ragInfo: extractRagInfoFromMessages(messages),
    chatId: row.chatId ?? undefined,
    // Case-owned workspace (seeded from the source chat on creation). Linked
    // files resolve here so they survive deletion of the originating chat.
    workspaceId: row.chatId ? caseWorkspaceContainer(row.id) : undefined,
  };
}

export async function getAllCases(): Promise<Case[]> {
  const dynamic = await listCaseLibrary();
  return [...dynamic.map(caseLibToCase), ...staticCases];
}

export async function getCase(code: string): Promise<Case | undefined> {
  const staticCase = staticCases.find((c) => c.code === code);
  if (staticCase) {
    return staticCase;
  }
  const id = Number(code);
  if (Number.isInteger(id) && id > 0) {
    const dbCase = await getCaseById(id);
    if (dbCase) {
      return caseLibToCase(dbCase);
    }
  }
  return undefined;
}
