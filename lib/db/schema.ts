import type { InferSelectModel } from "drizzle-orm";
import {
  bigint,
  boolean,
  foreignKey,
  index,
  int,
  json,
  mysqlTable,
  primaryKey,
  text,
  timestamp,
  unique,
  varchar,
} from "drizzle-orm/mysql-core";

export const user = mysqlTable(
  "idp_ai_user",
  {
    id: int("id").primaryKey().autoincrement(),
    email: varchar("email", { length: 128 }).notNull(),
    workNumber: varchar("workNumber", { length: 64 }),
    phone: varchar("phone", { length: 32 }),
    name: text("name"),
    rolesLocked: boolean("rolesLocked").notNull().default(false),
    guestToken: varchar("guestToken", { length: 64 }),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => ({
    emailIdx: unique("user_email_idx").on(table.email),
    workNumberIdx: unique("user_workNumber_idx").on(table.workNumber),
    guestTokenIdx: unique("user_guestToken_idx").on(table.guestToken),
  })
);

export type User = InferSelectModel<typeof user>;

// Role directory. Each row defines a role code (the same code stored on
// idp_ai_user_role.roleCode) together with its entitlement set. Role codes
// are free-form strings so IAM-synced roles can be configured here without a
// code change.
//
// `type` classifies the role's origin. The enum is defined in code (not the
// database) so new systems can be added without a migration. `builtin` roles
// (user/admin) are seeded and cannot be deleted; `custom` roles are created
// in the admin UI; `osw_ie` roles are auto-created on SSO login and inherit a
// snapshot of the `user` role's permissions by default.
export const role = mysqlTable(
  "idp_ai_role",
  {
    id: int("id").primaryKey().autoincrement(),
    roleCode: varchar("roleCode", { length: 128 }).notNull(),
    label: varchar("label", { length: 128 }).notNull(),
    description: text("description"),
    type: varchar("type", { length: 64 }).notNull().default("custom"),
    allowedTools: json("allowedTools").notNull(),
    allowedSkills: json("allowedSkills").notNull(),
    maxMessagesPerHour: bigint("maxMessagesPerHour", {
      mode: "number",
    }).notNull(),
    isAdmin: boolean("isAdmin").notNull().default(false),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => ({
    roleCodeIdx: unique("role_roleCode_idx").on(table.roleCode),
  })
);

export type Role = InferSelectModel<typeof role>;

export type RoleType = "builtin" | "osw_ie" | "custom";

export const BUILTIN_ROLE_CODES = ["user", "admin", "guest"] as const;

// A user may hold any number of role codes via idp_ai_user_role; permission
// sets are unioned across all of a user's roles. The join table stores the
// role code as a plain string; the canonical role definition lives in
// idp_ai_role. Unknown role codes (not present in idp_ai_role) contribute no
// permissions.
export const userRole = mysqlTable(
  "idp_ai_user_role",
  {
    id: int("id").primaryKey().autoincrement(),
    userId: int("userId")
      .notNull()
      .references(() => user.id),
    roleCode: varchar("roleCode", { length: 128 }).notNull(),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
  },
  (table) => ({
    userRoleIdx: unique("user_role_userId_roleCode_idx").on(
      table.userId,
      table.roleCode
    ),
  })
);

export type UserRole = InferSelectModel<typeof userRole>;

// Guest anti-abuse ledger: one row per anonymous identity created from an IP.
// Stores only a salted hash of the IP, never the raw address. Used to cap how
// many fresh guest identities a single IP may mint per day.
export const guestIp = mysqlTable(
  "idp_ai_guest_ip",
  {
    id: int("id").primaryKey().autoincrement(),
    ipHash: varchar("ipHash", { length: 64 }).notNull(),
    userId: int("userId")
      .notNull()
      .references(() => user.id),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
  },
  (table) => ({
    hashCreatedIdx: index("guest_ip_hash_created_idx").on(
      table.ipHash,
      table.createdAt
    ),
  })
);

export type GuestIp = InferSelectModel<typeof guestIp>;

export const chat = mysqlTable("idp_ai_chat", {
  id: varchar("id", { length: 64 }).primaryKey(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  title: text("title").notNull(),
  userId: int("userId")
    .notNull()
    .references(() => user.id),
  visibility: varchar("visibility", { length: 16 })
    .notNull()
    .default("private"),
  deletedAt: timestamp("deletedAt"),
});

export type Chat = InferSelectModel<typeof chat>;

export const message = mysqlTable(
  "idp_ai_message_v2",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    chatId: varchar("chatId", { length: 64 })
      .notNull()
      .references(() => chat.id),
    role: varchar("role", { length: 32 }).notNull(),
    parts: json("parts").notNull(),
    attachments: json("attachments").notNull(),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    deletedAt: timestamp("deletedAt"),
  },
  (table) => ({
    chatIdx: index("message_chat_idx").on(table.chatId),
    chatCreatedAtIdx: index("message_chat_createdAt_idx").on(
      table.chatId,
      table.createdAt
    ),
  })
);

export type DBMessage = InferSelectModel<typeof message>;

export const vote = mysqlTable(
  "idp_ai_vote_v2",
  {
    chatId: varchar("chatId", { length: 64 })
      .notNull()
      .references(() => chat.id),
    messageId: varchar("messageId", { length: 64 })
      .notNull()
      .references(() => message.id),
    isUpvoted: boolean("isUpvoted").notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.chatId, table.messageId] }),
  })
);

export type Vote = InferSelectModel<typeof vote>;

export const document = mysqlTable(
  "idp_ai_document",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    title: text("title").notNull(),
    content: text("content"),
    kind: varchar("kind", { length: 16 }).notNull().default("text"),
    userId: int("userId")
      .notNull()
      .references(() => user.id),
  },
  (table) => ({
    // Needed for composite FK from idp_ai_suggestion(documentId, documentCreatedAt)
    idCreatedAtIdx: unique("document_id_createdAt_uq").on(
      table.id,
      table.createdAt
    ),
  })
);

export type Document = InferSelectModel<typeof document>;

export const suggestion = mysqlTable(
  "idp_ai_suggestion",
  {
    id: int("id").primaryKey().autoincrement(),
    documentId: varchar("documentId", { length: 64 }).notNull(),
    documentCreatedAt: timestamp("documentCreatedAt").notNull(),
    originalText: text("originalText").notNull(),
    suggestedText: text("suggestedText").notNull(),
    description: text("description"),
    isResolved: boolean("isResolved").notNull().default(false),
    userId: int("userId")
      .notNull()
      .references(() => user.id),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.id] }),
    documentRef: foreignKey({
      name: "suggestion_document_fk",
      columns: [table.documentId, table.documentCreatedAt],
      foreignColumns: [document.id, document.createdAt],
    }),
  })
);

export type Suggestion = InferSelectModel<typeof suggestion>;

export const stream = mysqlTable(
  "idp_ai_stream",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    chatId: varchar("chatId", { length: 64 })
      .notNull()
      .references(() => chat.id),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
  },
  (table) => ({
    chatRef: foreignKey({
      columns: [table.chatId],
      foreignColumns: [chat.id],
    }),
  })
);

export type Stream = InferSelectModel<typeof stream>;

// Case library. Stores admin-curated conversations that are shown on the
// public /cases page (merged with the static cases built from
// lib/cases/*.json). `messages` are the sanitized CaseMessage[] rendered by
// the case player; the original chat is referenced for traceability.
// `id` is an auto-incrementing integer and doubles as the URL slug for
// /cases/[id], so no separate `code` column is needed.
export const caseLib = mysqlTable("idp_ai_case", {
  id: int("id").primaryKey().autoincrement(),
  title: text("title").notNull(),
  description: text("description"),
  category: varchar("category", { length: 128 }).notNull(),
  tags: json("tags").notNull(),
  messages: json("messages").notNull(),
  chatId: varchar("chatId", { length: 64 }),
  createdBy: int("createdBy")
    .notNull()
    .references(() => user.id),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
});

export type CaseLib = InferSelectModel<typeof caseLib>;
