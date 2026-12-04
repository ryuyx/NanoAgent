import { z } from "zod";

const textPartSchema = z.object({
  type: z.enum(["text"]),
  text: z.string().min(1).max(50_000),
});

const filePartSchema = z.object({
  type: z.enum(["file"]),
  mediaType: z.string().min(1).max(100),
  filename: z.string().min(1).max(255).optional(),
  // Accept both absolute URLs and relative paths (e.g. /uploads/file.jpg)
  url: z.union([z.string().url(), z.string().startsWith("/")]),
});

const partSchema = z.union([textPartSchema, filePartSchema]);

const userMessageSchema = z.object({
  id: z.string().uuid(),
  role: z.enum(["user"]),
  parts: z.array(partSchema),
});

const toolApprovalMessageSchema = z.object({
  id: z.string(),
  role: z.enum(["user", "assistant"]),
  parts: z.array(z.record(z.unknown())),
});

export const postRequestBodySchema = z.object({
  id: z.string().uuid(),
  message: userMessageSchema.optional(),
  messages: z.array(toolApprovalMessageSchema).optional(),
  selectedChatModel: z.string(),
  selectedVisibilityType: z.enum(["public", "private"]),
  selectedTools: z.array(z.string()).optional(),
  selectedSkills: z.array(z.string()).optional(),
  selectedAgent: z.string().optional(),
});

export type PostRequestBody = z.infer<typeof postRequestBodySchema>;
