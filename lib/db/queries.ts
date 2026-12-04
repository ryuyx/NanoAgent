import "server-only";

import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  like,
  lt,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import type { ArtifactKind } from "@/components/chat/artifact";
import type { VisibilityType } from "@/components/chat/visibility-selector";
import { ChatbotError } from "../errors";
import { buildRecentGuestIpWhere } from "./guest-ip-where";
import {
  BUILTIN_ROLE_CODES,
  type CaseLib,
  type Chat,
  caseLib,
  chat,
  type DBMessage,
  document,
  guestIp,
  message,
  type Role,
  type RoleType,
  role,
  type Suggestion,
  stream,
  suggestion,
  type User,
  user,
  userRole,
  vote,
} from "./schema";

const connection = mysql.createPool(process.env.MYSQL_URL ?? "");
const db = drizzle(connection);

function logDbError(context: {
  operation: string;
  details?: Record<string, unknown>;
  error: unknown;
}) {
  const { operation, details, error } = context;

  if (error instanceof Error) {
    console.error({
      scope: "db",
      operation,
      details,
      name: error.name,
      message: error.message,
      stack: error.stack,
      // 一些驱动（如 mysql2）会挂载额外字段
      cause: error.cause,
    });
    return;
  }

  console.error({
    scope: "db",
    operation,
    details,
    error,
  });
}

export async function getUser(email: string): Promise<User[]> {
  try {
    return await db.select().from(user).where(eq(user.email, email));
  } catch (_error) {
    logDbError({
      operation: "getUser",
      details: { email },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to get user by email"
    );
  }
}

export async function saveChat({
  id,
  userId,
  title,
  visibility,
}: {
  id: string;
  userId: number;
  title: string;
  visibility: VisibilityType;
}) {
  try {
    return await db.insert(chat).values({
      id,
      userId,
      title,
      visibility,
    });
  } catch (_error) {
    logDbError({
      operation: "saveChat",
      details: { id, userId, title, visibility },
      error: _error,
    });
    throw new ChatbotError("bad_request:database", "Failed to save chat");
  }
}

export async function deleteChatById({ id }: { id: string }) {
  try {
    const [chatRecord] = await db
      .select()
      .from(chat)
      .where(and(eq(chat.id, id), isNull(chat.deletedAt)));
    if (!chatRecord) {
      return null;
    }

    const chatId = chatRecord.id;
    const now = new Date();

    await db.delete(vote).where(eq(vote.chatId, chatId));
    await db.delete(stream).where(eq(stream.chatId, chatId));

    await db
      .update(message)
      .set({ deletedAt: now })
      .where(and(eq(message.chatId, chatId), isNull(message.deletedAt)));

    await db.update(chat).set({ deletedAt: now }).where(eq(chat.id, id));

    return chatRecord;
  } catch (_error) {
    logDbError({
      operation: "deleteChatById",
      details: { id },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to delete chat by id"
    );
  }
}

export async function deleteAllChatsByUserId({ userId }: { userId: number }) {
  try {
    const userChats = await db
      .select({ id: chat.id })
      .from(chat)
      .where(and(eq(chat.userId, userId), isNull(chat.deletedAt)));

    if (userChats.length === 0) {
      return { deletedCount: 0 };
    }

    const chatIds = userChats.map((c) => c.id);
    const now = new Date();

    await db.delete(vote).where(inArray(vote.chatId, chatIds));
    await db.delete(stream).where(inArray(stream.chatId, chatIds));

    await db
      .update(message)
      .set({ deletedAt: now })
      .where(and(inArray(message.chatId, chatIds), isNull(message.deletedAt)));

    await db
      .update(chat)
      .set({ deletedAt: now })
      .where(and(eq(chat.userId, userId), isNull(chat.deletedAt)));

    return { deletedCount: userChats.length };
  } catch (_error) {
    logDbError({
      operation: "deleteAllChatsByUserId",
      details: { userId },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to delete all chats by user id"
    );
  }
}

export async function getChatsByUserId({
  id,
  limit,
  startingAfter,
  endingBefore,
}: {
  id: number;
  limit: number;
  startingAfter: string | null;
  endingBefore: string | null;
}) {
  try {
    const extendedLimit = limit + 1;

    const query = (whereCondition?: SQL<unknown>) =>
      db
        .select()
        .from(chat)
        .where(
          whereCondition
            ? and(whereCondition, eq(chat.userId, id), isNull(chat.deletedAt))
            : and(eq(chat.userId, id), isNull(chat.deletedAt))
        )
        .orderBy(desc(chat.createdAt))
        .limit(extendedLimit);

    let filteredChats: Chat[] = [];

    if (startingAfter) {
      const [selectedChat] = await db
        .select()
        .from(chat)
        .where(and(eq(chat.id, startingAfter), isNull(chat.deletedAt)))
        .limit(1);

      if (!selectedChat) {
        throw new ChatbotError(
          "not_found:database",
          `Chat with id ${startingAfter} not found`
        );
      }

      filteredChats = await query(gt(chat.createdAt, selectedChat.createdAt));
    } else if (endingBefore) {
      const [selectedChat] = await db
        .select()
        .from(chat)
        .where(and(eq(chat.id, endingBefore), isNull(chat.deletedAt)))
        .limit(1);

      if (!selectedChat) {
        throw new ChatbotError(
          "not_found:database",
          `Chat with id ${endingBefore} not found`
        );
      }

      filteredChats = await query(lt(chat.createdAt, selectedChat.createdAt));
    } else {
      filteredChats = await query();
    }

    const hasMore = filteredChats.length > limit;
    const chats = hasMore ? filteredChats.slice(0, limit) : filteredChats;

    // 获取每条聊天的第一条用户消息
    const chatsWithFirstMessage = await Promise.all(
      chats.map(async (chatItem) => {
        const firstUserMessage = await db
          .select({
            parts: message.parts,
          })
          .from(message)
          .where(
            and(
              eq(message.chatId, chatItem.id),
              eq(message.role, "user"),
              isNull(message.deletedAt)
            )
          )
          .orderBy(asc(message.createdAt))
          .limit(1);

        let firstUserMessageText = "";
        if (firstUserMessage.length > 0 && firstUserMessage[0]?.parts) {
          // 从 parts 中提取文本内容
          const parts = firstUserMessage[0].parts as Array<{
            type: string;
            text?: string;
          }>;
          firstUserMessageText = parts
            .filter((part) => part.type === "text" && part.text)
            .map((part) => part.text)
            .join("");
        }

        return {
          ...chatItem,
          firstUserMessage: firstUserMessageText || chatItem.title || "新对话",
        };
      })
    );

    return {
      chats: chatsWithFirstMessage,
      hasMore,
    };
  } catch (_error) {
    logDbError({
      operation: "getChatsByUserId",
      details: { id, limit, startingAfter, endingBefore },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to get chats by user id"
    );
  }
}

export async function getChatById({ id }: { id: string }) {
  try {
    const [selectedChat] = await db
      .select()
      .from(chat)
      .where(and(eq(chat.id, id), isNull(chat.deletedAt)));
    if (!selectedChat) {
      return null;
    }

    return selectedChat;
  } catch (_error) {
    logDbError({
      operation: "getChatById",
      details: { id },
      error: _error,
    });
    throw new ChatbotError("bad_request:database", "Failed to get chat by id");
  }
}

type InsertMessage = Omit<DBMessage, "deletedAt">;

export async function saveMessages({
  messages,
}: {
  messages: InsertMessage[];
}) {
  try {
    // 幂等写入：LLM 失败后用户重试 / 重新生成会以相同消息 id 重发，而首次
    // 请求在调用 LLM 之前就已持久化该消息，普通 INSERT 会因主键冲突抛错，
    // 导致此后所有重试都停在数据库错误上。冲突时按本行插入值覆盖，并复活
    // 软删行（deletedAt = null）。createdAt 保留首次写入时间以维持排序。
    return await db
      .insert(message)
      .values(messages)
      .onDuplicateKeyUpdate({
        set: {
          role: sql`values(role)`,
          parts: sql`values(parts)`,
          attachments: sql`values(attachments)`,
          deletedAt: sql`null`,
        },
      });
  } catch (_error) {
    logDbError({
      operation: "saveMessages",
      error: _error,
    });
    throw new ChatbotError("bad_request:database", "Failed to save messages");
  }
}

export async function updateMessage({
  id,
  parts,
}: {
  id: string;
  parts: DBMessage["parts"];
}) {
  try {
    return await db.update(message).set({ parts }).where(eq(message.id, id));
  } catch (_error) {
    logDbError({
      operation: "updateMessage",
      details: { id, parts },
      error: _error,
    });
    throw new ChatbotError("bad_request:database", "Failed to update message");
  }
}

export async function getMessagesByChatId({ id }: { id: string }) {
  try {
    return await db
      .select()
      .from(message)
      .where(and(eq(message.chatId, id), isNull(message.deletedAt)))
      .orderBy(asc(message.createdAt));
  } catch (_error) {
    logDbError({
      operation: "getMessagesByChatId",
      details: { id },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to get messages by chat id"
    );
  }
}

export async function voteMessage({
  chatId,
  messageId,
  type,
}: {
  chatId: string;
  messageId: string;
  type: "up" | "down";
}) {
  try {
    const [existingVote] = await db
      .select()
      .from(vote)
      .where(eq(vote.messageId, messageId));

    if (existingVote) {
      return await db
        .update(vote)
        .set({ isUpvoted: type === "up" })
        .where(and(eq(vote.messageId, messageId), eq(vote.chatId, chatId)));
    }
    return await db.insert(vote).values({
      chatId,
      messageId,
      isUpvoted: type === "up",
    });
  } catch (_error) {
    logDbError({
      operation: "voteMessage",
      details: { chatId, messageId, type },
      error: _error,
    });
    throw new ChatbotError("bad_request:database", "Failed to vote message");
  }
}

export async function getVotesByChatId({ id }: { id: string }) {
  try {
    return await db.select().from(vote).where(eq(vote.chatId, id));
  } catch (_error) {
    logDbError({
      operation: "getVotesByChatId",
      details: { id },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to get votes by chat id"
    );
  }
}

export async function saveDocument({
  id,
  title,
  kind,
  content,
  userId,
}: {
  id: string;
  title: string;
  kind: ArtifactKind;
  content: string;
  userId: number;
}) {
  try {
    return await db.insert(document).values({
      id,
      title,
      kind,
      content,
      userId,
    });
  } catch (_error) {
    logDbError({
      operation: "saveDocument",
      details: { id, title, kind, content, userId },
      error: _error,
    });
    throw new ChatbotError("bad_request:database", "Failed to save document");
  }
}

export async function updateDocumentContent({
  id,
  content,
}: {
  id: string;
  content: string;
}) {
  try {
    const docs = await db
      .select()
      .from(document)
      .where(eq(document.id, id))
      .orderBy(desc(document.createdAt))
      .limit(1);

    const latest = docs[0];
    if (!latest) {
      throw new ChatbotError("not_found:database", "Document not found");
    }

    return await db
      .update(document)
      .set({ content })
      .where(
        and(eq(document.id, id), eq(document.createdAt, latest.createdAt))
      );
  } catch (_error) {
    logDbError({
      operation: "updateDocumentContent",
      details: { id, content },
      error: _error,
    });
    if (_error instanceof ChatbotError) {
      throw _error;
    }
    throw new ChatbotError(
      "bad_request:database",
      "Failed to update document content"
    );
  }
}

export async function getDocumentsById({ id }: { id: string }) {
  try {
    const documents = await db
      .select()
      .from(document)
      .where(eq(document.id, id))
      .orderBy(asc(document.createdAt));

    return documents;
  } catch (_error) {
    logDbError({
      operation: "getDocumentsById",
      details: { id },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to get documents by id"
    );
  }
}

export async function getDocumentById({ id }: { id: string }) {
  try {
    const [selectedDocument] = await db
      .select()
      .from(document)
      .where(eq(document.id, id))
      .orderBy(desc(document.createdAt));

    return selectedDocument;
  } catch (_error) {
    logDbError({
      operation: "getDocumentById",
      details: { id },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to get document by id"
    );
  }
}

export async function deleteDocumentsByIdAfterTimestamp({
  id,
  timestamp,
}: {
  id: string;
  timestamp: Date;
}) {
  try {
    const [docRecord] = await db
      .select()
      .from(document)
      .where(eq(document.id, id))
      .limit(1);

    if (!docRecord) {
      return [];
    }

    await db
      .delete(suggestion)
      .where(
        and(
          eq(suggestion.documentId, docRecord.id),
          gt(suggestion.documentCreatedAt, timestamp)
        )
      );

    return await db
      .delete(document)
      .where(and(eq(document.id, id), gt(document.createdAt, timestamp)));
  } catch (_error) {
    logDbError({
      operation: "deleteDocumentsByIdAfterTimestamp",
      details: { id, timestamp },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to delete documents by id after timestamp"
    );
  }
}

type InsertSuggestion = Omit<Suggestion, "id">;

export async function saveSuggestions({
  suggestions: suggestionsData,
}: {
  suggestions: InsertSuggestion[];
}) {
  try {
    return await db.insert(suggestion).values(suggestionsData);
  } catch (_error) {
    logDbError({
      operation: "saveSuggestions",
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to save suggestions"
    );
  }
}

export async function getSuggestionsByDocumentId({
  documentId,
}: {
  documentId: string;
}) {
  try {
    // First get the document by its id to check existence / relationship
    const [doc] = await db
      .select()
      .from(document)
      .where(eq(document.id, documentId))
      .limit(1);

    if (!doc) {
      return [];
    }

    return await db
      .select()
      .from(suggestion)
      .where(eq(suggestion.documentId, doc.id));
  } catch (_error) {
    logDbError({
      operation: "getSuggestionsByDocumentId",
      details: { documentId },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to get suggestions by document id"
    );
  }
}

export async function getMessageById({ id }: { id: string }) {
  try {
    return await db
      .select()
      .from(message)
      .where(and(eq(message.id, id), isNull(message.deletedAt)));
  } catch (_error) {
    logDbError({
      operation: "getMessageById",
      details: { id },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to get message by id"
    );
  }
}

export async function deleteMessagesByChatIdAfterTimestamp({
  chatId,
  timestamp,
}: {
  chatId: string;
  timestamp: Date;
}) {
  try {
    const messagesToDelete = await db
      .select({ id: message.id })
      .from(message)
      .where(
        and(
          eq(message.chatId, chatId),
          gte(message.createdAt, timestamp),
          isNull(message.deletedAt)
        )
      );

    const messageIds = messagesToDelete.map(
      (currentMessage) => currentMessage.id
    );

    if (messageIds.length > 0) {
      await db
        .delete(vote)
        .where(
          and(eq(vote.chatId, chatId), inArray(vote.messageId, messageIds))
        );

      return await db
        .update(message)
        .set({ deletedAt: new Date() })
        .where(
          and(
            eq(message.chatId, chatId),
            inArray(message.id, messageIds),
            isNull(message.deletedAt)
          )
        );
    }
  } catch (_error) {
    logDbError({
      operation: "deleteMessagesByChatIdAfterTimestamp",
      details: { chatId, timestamp },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to delete messages by chat id after timestamp"
    );
  }
}

export async function updateChatVisibilityById({
  chatId,
  visibility,
}: {
  chatId: string;
  visibility: "private" | "public";
}) {
  try {
    return await db.update(chat).set({ visibility }).where(eq(chat.id, chatId));
  } catch (_error) {
    logDbError({
      operation: "updateChatVisibilityById",
      details: { chatId, visibility },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to update chat visibility by id"
    );
  }
}

export async function updateChatTitleById({
  chatId,
  title,
}: {
  chatId: string;
  title: string;
}) {
  try {
    return await db.update(chat).set({ title }).where(eq(chat.id, chatId));
  } catch (_error) {
    logDbError({
      operation: "updateChatTitleById",
      details: { chatId, title },
      error: _error,
    });
    return;
  }
}

export async function getMessageCountByUserId({
  id,
  differenceInHours,
}: {
  id: number;
  differenceInHours: number;
}) {
  try {
    const cutoffTime = new Date(
      Date.now() - differenceInHours * 60 * 60 * 1000
    );

    const [stats] = await db
      .select({ count: count(message.id) })
      .from(message)
      .innerJoin(chat, eq(message.chatId, chat.id))
      .where(
        and(
          eq(chat.userId, id),
          gte(message.createdAt, cutoffTime),
          eq(message.role, "user"),
          isNull(chat.deletedAt),
          isNull(message.deletedAt)
        )
      );

    return stats?.count ?? 0;
  } catch (_error) {
    logDbError({
      operation: "getMessageCountByUserId",
      details: { id, differenceInHours },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to get message count by user id"
    );
  }
}

export async function createStreamId({
  streamId,
  chatId,
}: {
  streamId: string;
  chatId: string;
}) {
  try {
    await db.insert(stream).values({ id: streamId, chatId });
  } catch (_error) {
    logDbError({
      operation: "createStreamId",
      details: { streamId, chatId },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to create stream id"
    );
  }
}

export async function getStreamIdsByChatId({ chatId }: { chatId: string }) {
  try {
    const streamIds = await db
      .select({ id: stream.id })
      .from(stream)
      .where(eq(stream.chatId, chatId))
      .orderBy(asc(stream.createdAt));

    return streamIds.map(({ id }) => id);
  } catch (_error) {
    logDbError({
      operation: "getStreamIdsByChatId",
      details: { chatId },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to get stream ids by chat id"
    );
  }
}

export async function getUserByWorkNumber(workNumber: string): Promise<User[]> {
  try {
    if (workNumber.trim().length === 0) {
      return [];
    }

    return await db.select().from(user).where(eq(user.workNumber, workNumber));
  } catch (_error) {
    logDbError({
      operation: "getUserByWorkNumber",
      details: { workNumber },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to get user by work number"
    );
  }
}

export async function getRolesForUser(userId: number): Promise<string[]> {
  try {
    const rows = await db
      .select({ roleCode: userRole.roleCode })
      .from(userRole)
      .where(eq(userRole.userId, userId));
    return rows.map((r) => r.roleCode);
  } catch (_error) {
    logDbError({
      operation: "getRolesForUser",
      details: { userId },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to get roles for user"
    );
  }
}

export async function setRolesForUser(
  userId: number,
  roleCodes: string[]
): Promise<string[]> {
  try {
    const codes = [...new Set(roleCodes)].filter((r) => r.trim().length > 0);

    await db.delete(userRole).where(eq(userRole.userId, userId));

    if (codes.length > 0) {
      await db
        .insert(userRole)
        .values(codes.map((roleCode) => ({ userId, roleCode })));
    }

    return codes;
  } catch (_error) {
    logDbError({
      operation: "setRolesForUser",
      details: { userId, roleCodes },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to set roles for user"
    );
  }
}

export async function createSsoUser(input: {
  email: string;
  name: string;
  workNumber: string;
  phone: string;
}): Promise<User[]> {
  try {
    const email = input.email.trim();
    const name = input.name.trim();
    const workNumber = input.workNumber.trim();
    const phone = input.phone.trim();

    const [existing] = await getUserByWorkNumber(workNumber);
    if (existing) {
      return [existing];
    }

    const created = await db
      .insert(user)
      .values({
        email,
        name,
        workNumber,
        phone,
      })
      .$returningId();

    const createdId = created.at(0)?.id;
    if (!createdId) {
      throw new ChatbotError(
        "bad_request:database",
        "Failed to create sso user"
      );
    }

    // A new user always starts with the baseline `user` role so they have a
    // valid grant set before any IAM sync or admin assignment happens.
    await db.insert(userRole).values({
      userId: createdId,
      roleCode: BUILTIN_ROLE_CODES[0],
    });

    const [createdUser] = await db
      .select()
      .from(user)
      .where(eq(user.id, createdId))
      .limit(1);

    if (!createdUser) {
      throw new ChatbotError("bad_request:database", "Failed to load sso user");
    }

    return [createdUser];
  } catch (_error) {
    logDbError({
      operation: "createSsoUser",
      details: { input },
      error: _error,
    });
    throw new ChatbotError("bad_request:database", "Failed to create sso user");
  }
}

// ---------------------------------------------------------------------------
// Role directory (idp_ai_role)
// ---------------------------------------------------------------------------

/**
 * Ensure every role code from an IAM source has a row in the role directory.
 * Unknown codes are auto-created with `type = "osw_ie"` and a permission
 * snapshot copied from the `user` builtin role (or an osw_ie `user` role if
 * present). Returns the list of role codes that are valid for entitlement
 * resolution.
 */
export async function ensureRolesFromCodes(
  codes: readonly string[],
  snapshotRoleCode = "user"
): Promise<string[]> {
  try {
    const validCodes: string[] = [];
    const unknownCodes: string[] = [];

    const existing = await getRolesByCodes(codes);
    const existingSet = new Set(existing.map((r) => r.roleCode));

    for (const code of codes) {
      const trimmed = code.trim();
      if (!trimmed) {
        continue;
      }
      if (existingSet.has(trimmed)) {
        validCodes.push(trimmed);
        continue;
      }
      // Only auto-create codes that aren't locally reserved builtins.
      if ((BUILTIN_ROLE_CODES as readonly string[]).includes(trimmed)) {
        validCodes.push(trimmed);
        continue;
      }
      unknownCodes.push(trimmed);
    }

    if (unknownCodes.length === 0) {
      return validCodes;
    }

    const snapshotRaw = await db
      .select()
      .from(role)
      .where(eq(role.roleCode, snapshotRoleCode))
      .limit(1);
    const snapshot = snapshotRaw[0];

    const now = new Date();
    await db.insert(role).values(
      unknownCodes.map((code) => ({
        roleCode: code,
        label: code,
        description: "Auto-created from IAM sign in",
        allowedTools: snapshot?.allowedTools ?? [],
        allowedSkills: snapshot?.allowedSkills ?? [],
        maxMessagesPerHour: snapshot?.maxMessagesPerHour ?? 30,
        isAdmin: false,
        type: "osw_ie" as RoleType,
        updatedAt: now,
      }))
    );

    return [...validCodes, ...unknownCodes];
  } catch (_error) {
    logDbError({
      operation: "ensureRolesFromCodes",
      details: { codes, snapshotRoleCode },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to ensure roles from codes"
    );
  }
}

export async function getAllRoles(): Promise<Role[]> {
  try {
    return await db.select().from(role).orderBy(asc(role.roleCode));
  } catch (_error) {
    logDbError({ operation: "getAllRoles", error: _error });
    throw new ChatbotError("bad_request:database", "Failed to get roles");
  }
}

export async function getRolesByCodes(
  codes: readonly string[]
): Promise<Role[]> {
  if (codes.length === 0) {
    return [];
  }
  try {
    return await db
      .select()
      .from(role)
      .where(inArray(role.roleCode, [...codes]));
  } catch (_error) {
    logDbError({
      operation: "getRolesByCodes",
      details: { codes },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to get roles by codes"
    );
  }
}

export async function getRoleByCode(code: string): Promise<Role | null> {
  try {
    const [row] = await db
      .select()
      .from(role)
      .where(eq(role.roleCode, code))
      .limit(1);
    return row ?? null;
  } catch (_error) {
    logDbError({
      operation: "getRoleByCode",
      details: { code },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to get role by code"
    );
  }
}

export async function getRoleById(id: number): Promise<Role | null> {
  try {
    const [row] = await db.select().from(role).where(eq(role.id, id)).limit(1);
    return row ?? null;
  } catch (_error) {
    logDbError({
      operation: "getRoleById",
      details: { id },
      error: _error,
    });
    throw new ChatbotError("bad_request:database", "Failed to get role by id");
  }
}

export async function createRole(input: {
  roleCode: string;
  label: string;
  description?: string;
  allowedTools: string[];
  allowedSkills: string[];
  maxMessagesPerHour: number;
  isAdmin: boolean;
  type?: RoleType;
}): Promise<Role> {
  try {
    const code = input.roleCode.trim();
    if (!code) {
      throw new ChatbotError("bad_request:database", "roleCode is required");
    }
    const type = input.type ?? "custom";
    if (type === "builtin") {
      throw new ChatbotError(
        "bad_request:database",
        "Builtin roles cannot be created manually"
      );
    }
    await db.insert(role).values({
      roleCode: code,
      label: input.label.trim() || code,
      description: input.description ?? null,
      allowedTools: input.allowedTools,
      allowedSkills: input.allowedSkills,
      maxMessagesPerHour: input.maxMessagesPerHour,
      isAdmin: input.isAdmin,
      type,
    });
    const created = await getRoleByCode(code);
    if (!created) {
      throw new ChatbotError(
        "bad_request:database",
        "Failed to load created role"
      );
    }
    return created;
  } catch (_error) {
    logDbError({
      operation: "createRole",
      details: { input },
      error: _error,
    });
    if (_error instanceof ChatbotError) {
      throw _error;
    }
    throw new ChatbotError("bad_request:database", "Failed to create role");
  }
}

export async function updateRole(
  id: number,
  patch: {
    label?: string;
    description?: string;
    allowedTools?: string[];
    allowedSkills?: string[];
    maxMessagesPerHour?: number;
    isAdmin?: boolean;
  }
): Promise<Role | null> {
  try {
    const existing = await getRoleById(id);
    if (!existing) {
      return null;
    }
    if (existing.type === "builtin" && patch.isAdmin !== undefined) {
      throw new ChatbotError(
        "bad_request:database",
        "Builtin role isAdmin cannot be changed"
      );
    }
    await db
      .update(role)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(role.id, id));
    return await getRoleById(id);
  } catch (_error) {
    logDbError({
      operation: "updateRole",
      details: { id, patch },
      error: _error,
    });
    if (_error instanceof ChatbotError) {
      throw _error;
    }
    throw new ChatbotError("bad_request:database", "Failed to update role");
  }
}

export async function deleteRole(id: number): Promise<void> {
  try {
    const existing = await getRoleById(id);
    if (!existing) {
      return;
    }
    if (existing.type === "builtin") {
      throw new ChatbotError(
        "bad_request:database",
        "Builtin roles cannot be deleted"
      );
    }
    if (existing.isAdmin) {
      throw new ChatbotError(
        "bad_request:database",
        "Platform admin roles cannot be deleted"
      );
    }
    await db.delete(role).where(eq(role.id, id));
  } catch (_error) {
    logDbError({
      operation: "deleteRole",
      details: { id },
      error: _error,
    });
    if (_error instanceof ChatbotError) {
      throw _error;
    }
    throw new ChatbotError("bad_request:database", "Failed to delete role");
  }
}

// ---------------------------------------------------------------------------
// User admin (list users, manage roles lock)
// ---------------------------------------------------------------------------
// User admin (list users, manage roles lock). Guests are excluded: they are
// real user rows but anonymous, and listing them would bury real accounts.
export async function listUsers({
  limit,
  offset,
  search,
}: {
  limit: number;
  offset: number;
  search?: string;
}): Promise<{ users: User[]; total: number }> {
  try {
    const condition = search
      ? and(
          isNull(user.guestToken),
          or(
            eq(user.email, search),
            like(user.email, `%${search}%`),
            eq(user.workNumber, search),
            like(user.workNumber, `%${search}%`),
            like(user.name, `%${search}%`)
          )
        )
      : isNull(user.guestToken);

    const [rows, [countRow]] = await Promise.all([
      db
        .select()
        .from(user)
        .where(condition)
        .orderBy(desc(user.createdAt))
        .limit(limit)
        .offset(offset),
      db
        .select({ value: count(user.id) })
        .from(user)
        .where(condition),
    ]);

    return { users: rows, total: countRow?.value ?? 0 };
  } catch (_error) {
    logDbError({
      operation: "listUsers",
      details: { limit, offset, search },
      error: _error,
    });
    throw new ChatbotError("bad_request:database", "Failed to list users");
  }
}

export async function getUserById(id: number): Promise<User | null> {
  try {
    const [row] = await db.select().from(user).where(eq(user.id, id)).limit(1);
    return row ?? null;
  } catch (_error) {
    logDbError({
      operation: "getUserById",
      details: { id },
      error: _error,
    });
    throw new ChatbotError("bad_request:database", "Failed to get user by id");
  }
}

export async function setUserRolesLocked(
  userId: number,
  locked: boolean
): Promise<void> {
  try {
    await db
      .update(user)
      .set({ rolesLocked: locked, updatedAt: new Date() })
      .where(eq(user.id, userId));
  } catch (_error) {
    logDbError({
      operation: "setUserRolesLocked",
      details: { userId, locked },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to set user rolesLocked"
    );
  }
}

// ---------------------------------------------------------------------------
// Case library (admin-curated conversations shown on /cases)
// ---------------------------------------------------------------------------

export async function listCaseLibrary(): Promise<CaseLib[]> {
  try {
    return await db.select().from(caseLib).orderBy(desc(caseLib.createdAt));
  } catch (_error) {
    logDbError({
      operation: "listCaseLibrary",
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to list case library"
    );
  }
}

export async function getCaseById(id: number): Promise<CaseLib | null> {
  try {
    const [row] = await db
      .select()
      .from(caseLib)
      .where(eq(caseLib.id, id))
      .limit(1);
    return row ?? null;
  } catch (_error) {
    logDbError({
      operation: "getCaseById",
      details: { id },
      error: _error,
    });
    throw new ChatbotError("bad_request:database", "Failed to get case by id");
  }
}

type InsertCase = Omit<CaseLib, "id" | "createdAt">;

export async function createCase({
  input,
}: {
  input: InsertCase;
}): Promise<CaseLib> {
  try {
    const [result] = await db.insert(caseLib).values(input);
    const insertedId = (result as { insertId: number }).insertId;
    const created = await getCaseById(insertedId);
    if (!created) {
      throw new ChatbotError("bad_request:database", "Failed to create case");
    }
    return created;
  } catch (_error) {
    if (_error instanceof ChatbotError) {
      throw _error;
    }
    logDbError({
      operation: "createCase",
      error: _error,
    });
    throw new ChatbotError("bad_request:database", "Failed to create case");
  }
}

export async function deleteCaseById(id: number): Promise<void> {
  try {
    await db.delete(caseLib).where(eq(caseLib.id, id));
  } catch (_error) {
    logDbError({
      operation: "deleteCaseById",
      details: { id },
      error: _error,
    });
    throw new ChatbotError("bad_request:database", "Failed to delete case");
  }
}

export async function updateCaseById(
  id: number,
  patch: Partial<Pick<CaseLib, "title" | "description" | "category" | "tags">>
): Promise<CaseLib> {
  try {
    await db.update(caseLib).set(patch).where(eq(caseLib.id, id));
    const updated = await getCaseById(id);
    if (!updated) {
      throw new ChatbotError("bad_request:database", "Failed to update case");
    }
    return updated;
  } catch (_error) {
    if (_error instanceof ChatbotError) {
      throw _error;
    }
    logDbError({
      operation: "updateCaseById",
      details: { id },
      error: _error,
    });
    throw new ChatbotError("bad_request:database", "Failed to update case");
  }
}

// ---------------------------------------------------------------------------
// Guest identity
// ---------------------------------------------------------------------------

export async function getUserByGuestToken(token: string): Promise<User[]> {
  try {
    if (token.trim().length === 0) {
      return [];
    }

    return await db.select().from(user).where(eq(user.guestToken, token));
  } catch (_error) {
    logDbError({
      operation: "getUserByGuestToken",
      details: { token },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to get user by guest token"
    );
  }
}

/**
 * Create the anonymous user row backing a guest identity, plus its `guest`
 * role grant. Concurrent calls with the same token can race on the unique
 * index; the loser falls back to reading the row the winner inserted.
 */
export async function createGuestUser(input: {
  token: string;
}): Promise<User> {
  try {
    const created = await db
      .insert(user)
      .values({
        email: `guest-${input.token}@guest.local`,
        name: "游客",
        guestToken: input.token,
      })
      .$returningId();

    const createdId = created.at(0)?.id;
    if (!createdId) {
      throw new ChatbotError(
        "bad_request:database",
        "Failed to create guest user"
      );
    }

    await db.insert(userRole).values({
      userId: createdId,
      roleCode: "guest",
    });

    const [createdUser] = await db
      .select()
      .from(user)
      .where(eq(user.id, createdId))
      .limit(1);

    if (!createdUser) {
      throw new ChatbotError(
        "bad_request:database",
        "Failed to load guest user"
      );
    }

    return createdUser;
  } catch (_error) {
    // A concurrent insert of the same token wins the unique index; return it.
    const [existing] = await getUserByGuestToken(input.token);
    if (existing) {
      return existing;
    }
    logDbError({
      operation: "createGuestUser",
      details: { input },
      error: _error,
    });
    throw new ChatbotError("bad_request:database", "Failed to create guest user");
  }
}

/**
 * Total user-authored messages a user has ever sent, with no time window.
 * Mirrors `getMessageCountByUserId` but is meant for a lifetime cap (guests)
 * rather than an hourly one.
 */
export async function getTotalUserMessageCountByUserId({
  id,
}: {
  id: number;
}): Promise<number> {
  try {
    const [stats] = await db
      .select({ count: count(message.id) })
      .from(message)
      .innerJoin(chat, eq(message.chatId, chat.id))
      .where(
        and(
          eq(chat.userId, id),
          eq(message.role, "user"),
          isNull(chat.deletedAt),
          isNull(message.deletedAt)
        )
      );

    return stats?.count ?? 0;
  } catch (_error) {
    logDbError({
      operation: "getTotalUserMessageCountByUserId",
      details: { id },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to count total messages by user id"
    );
  }
}

export async function recordGuestIp({
  ipHash,
  userId,
}: {
  ipHash: string;
  userId: number;
}): Promise<void> {
  try {
    await db.insert(guestIp).values({ ipHash, userId });
  } catch (_error) {
    logDbError({
      operation: "recordGuestIp",
      details: { ipHash, userId },
      error: _error,
    });
    throw new ChatbotError("bad_request:database", "Failed to record guest ip");
  }
}

export async function countRecentGuestIps(
  ipHash: string,
  withinHours: number
): Promise<number> {
  try {
    const { cutoff } = buildRecentGuestIpWhere(ipHash, withinHours);
    const [stats] = await db
      .select({ count: count(guestIp.id) })
      .from(guestIp)
      .where(
        and(eq(guestIp.ipHash, ipHash), gte(guestIp.createdAt, cutoff))
      );

    return stats?.count ?? 0;
  } catch (_error) {
    logDbError({
      operation: "countRecentGuestIps",
      details: { ipHash, withinHours },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to count recent guest ips"
    );
  }
}

/**
 * Idempotently ensure the env-configured administrator exists locally and
 * holds the `admin` role. Authentication itself is env-based; this only makes
 * sure the session has a real user row and an admin grant to resolve against.
 */
export async function ensureLocalAdminUser(email: string): Promise<User> {
  try {
    const [existing] = await getUser(email);
    let dbUser = existing;

    if (!dbUser) {
      const created = await db
        .insert(user)
        .values({ email, name: email })
        .$returningId();
      const createdId = created.at(0)?.id;
      if (!createdId) {
        throw new ChatbotError(
          "bad_request:database",
          "Failed to create admin user"
        );
      }
      const [loaded] = await db
        .select()
        .from(user)
        .where(eq(user.id, createdId))
        .limit(1);
      if (!loaded) {
        throw new ChatbotError(
          "bad_request:database",
          "Failed to load admin user"
        );
      }
      dbUser = loaded;
    }

    const roleCodes = await getRolesForUser(dbUser.id);
    if (!roleCodes.includes("admin")) {
      await db
        .insert(userRole)
        .values({ userId: dbUser.id, roleCode: "admin" })
        .onDuplicateKeyUpdate({ set: { roleCode: "admin" } });
    }

    return dbUser;
  } catch (_error) {
    if (_error instanceof ChatbotError) {
      throw _error;
    }
    logDbError({
      operation: "ensureLocalAdminUser",
      details: { email },
      error: _error,
    });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to ensure local admin user"
    );
  }
}
