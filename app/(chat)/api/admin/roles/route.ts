import { z } from "zod";
import { ALLOW_ALL } from "@/lib/ai/entitlements";
import {
  ALL_TOOL_NAMES,
  CONFIGURABLE_TOOL_NAMES,
} from "@/lib/ai/tools/tool-catalog";
import { requirePlatformAdmin } from "@/lib/auth/admin";
import { createRole, getAllRoles } from "@/lib/db/queries";
import { ChatbotError } from "@/lib/errors";

const MAX_MESSAGES_SENTINEL = Number.MAX_SAFE_INTEGER;

const createRoleSchema = z.object({
  roleCode: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[a-zA-Z0-9_-]+$/, "Only letters, digits, underscore and dash"),
  label: z.string().min(1).max(128),
  description: z.string().max(2000).optional(),
  allowedTools: z
    .array(z.string())
    .refine(
      (arr) =>
        arr.includes(ALLOW_ALL) ||
        arr.every((t) => ALL_TOOL_NAMES.includes(t as never))
    ),
  allowedSkills: z.array(z.string()),
  maxMessagesPerHour: z.number().int().min(0).max(MAX_MESSAGES_SENTINEL),
  isAdmin: z.boolean(),
  type: z.enum(["custom", "osw_ie"]).default("custom"),
});

export async function GET() {
  try {
    await requirePlatformAdmin();
    const roles = await getAllRoles();
    return Response.json({ roles });
  } catch (error) {
    if (error instanceof ChatbotError) {
      return error.toResponse();
    }
    throw error;
  }
}

export async function POST(request: Request) {
  try {
    await requirePlatformAdmin();

    const body = (await request.json()) as unknown;
    const parsed = createRoleSchema.safeParse(body);
    if (!parsed.success) {
      return new ChatbotError(
        "bad_request:api",
        parsed.error.issues.map((i) => i.message).join("; ")
      ).toResponse();
    }

    // Builtin tools are always on; filter them out of the stored set so the
    // permission matrix stays clean. "*" expands at resolve time.
    const tools = parsed.data.allowedTools.includes(ALLOW_ALL)
      ? [ALLOW_ALL]
      : [...new Set(parsed.data.allowedTools)].filter((t) =>
          CONFIGURABLE_TOOL_NAMES.includes(t as never)
        );

    const skills = parsed.data.allowedSkills.includes(ALLOW_ALL)
      ? [ALLOW_ALL]
      : [...new Set(parsed.data.allowedSkills)];

    const created = await createRole({
      roleCode: parsed.data.roleCode,
      label: parsed.data.label,
      description: parsed.data.description,
      allowedTools: tools,
      allowedSkills: skills,
      maxMessagesPerHour: parsed.data.maxMessagesPerHour,
      isAdmin: parsed.data.isAdmin,
      type: parsed.data.type,
    });

    return Response.json({ role: created }, { status: 201 });
  } catch (error) {
    if (error instanceof ChatbotError) {
      return error.toResponse();
    }
    throw error;
  }
}
