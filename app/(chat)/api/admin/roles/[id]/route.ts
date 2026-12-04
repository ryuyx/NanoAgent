import { z } from "zod";
import { ALLOW_ALL } from "@/lib/ai/entitlements";
import {
  ALL_TOOL_NAMES,
  CONFIGURABLE_TOOL_NAMES,
} from "@/lib/ai/tools/tool-catalog";
import { requirePlatformAdmin } from "@/lib/auth/admin";
import { deleteRole, getRoleById, updateRole } from "@/lib/db/queries";
import { ChatbotError } from "@/lib/errors";

const MAX_MESSAGES_SENTINEL = Number.MAX_SAFE_INTEGER;

const patchRoleSchema = z.object({
  label: z.string().min(1).max(128).optional(),
  description: z.string().max(2000).nullable().optional(),
  allowedTools: z
    .array(z.string())
    .refine(
      (arr) =>
        arr.includes(ALLOW_ALL) ||
        arr.every((t) => ALL_TOOL_NAMES.includes(t as never))
    )
    .optional(),
  allowedSkills: z.array(z.string()).optional(),
  maxMessagesPerHour: z
    .number()
    .int()
    .min(0)
    .max(MAX_MESSAGES_SENTINEL)
    .optional(),
  isAdmin: z.boolean().optional(),
});

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requirePlatformAdmin();
    const { id } = await params;
    const roleId = Number(id);
    if (Number.isNaN(roleId)) {
      return new ChatbotError(
        "bad_request:api",
        "Invalid role id"
      ).toResponse();
    }
    const role = await getRoleById(roleId);
    if (!role) {
      return new ChatbotError("not_found:api", "Role not found").toResponse();
    }
    return Response.json({ role });
  } catch (error) {
    if (error instanceof ChatbotError) {
      return error.toResponse();
    }
    throw error;
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requirePlatformAdmin();
    const { id } = await params;
    const roleId = Number(id);
    if (Number.isNaN(roleId)) {
      return new ChatbotError(
        "bad_request:api",
        "Invalid role id"
      ).toResponse();
    }

    const existing = await getRoleById(roleId);
    if (!existing) {
      return new ChatbotError("not_found:api", "Role not found").toResponse();
    }

    const body = (await request.json()) as unknown;
    const parsed = patchRoleSchema.safeParse(body);
    if (!parsed.success) {
      return new ChatbotError(
        "bad_request:api",
        parsed.error.issues.map((i) => i.message).join("; ")
      ).toResponse();
    }

    const patch: Record<string, unknown> = {};
    if (parsed.data.label !== undefined) {
      patch.label = parsed.data.label;
    }
    if (parsed.data.description !== undefined) {
      patch.description = parsed.data.description;
    }
    if (parsed.data.maxMessagesPerHour !== undefined) {
      patch.maxMessagesPerHour = parsed.data.maxMessagesPerHour;
    }
    if (parsed.data.isAdmin !== undefined) {
      patch.isAdmin = parsed.data.isAdmin;
    }
    if (parsed.data.allowedTools !== undefined) {
      patch.allowedTools = parsed.data.allowedTools.includes(ALLOW_ALL)
        ? [ALLOW_ALL]
        : [...new Set(parsed.data.allowedTools)].filter((t) =>
            CONFIGURABLE_TOOL_NAMES.includes(t as never)
          );
    }
    if (parsed.data.allowedSkills !== undefined) {
      patch.allowedSkills = parsed.data.allowedSkills.includes(ALLOW_ALL)
        ? [ALLOW_ALL]
        : [...new Set(parsed.data.allowedSkills)];
    }

    const updated = await updateRole(roleId, patch as never);
    return Response.json({ role: updated });
  } catch (error) {
    if (error instanceof ChatbotError) {
      return error.toResponse();
    }
    throw error;
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requirePlatformAdmin();
    const { id } = await params;
    const roleId = Number(id);
    if (Number.isNaN(roleId)) {
      return new ChatbotError(
        "bad_request:api",
        "Invalid role id"
      ).toResponse();
    }
    await deleteRole(roleId);
    return new Response(null, { status: 204 });
  } catch (error) {
    if (error instanceof ChatbotError) {
      return error.toResponse();
    }
    throw error;
  }
}
