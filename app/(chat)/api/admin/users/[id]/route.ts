import { z } from "zod";
import { requirePlatformAdmin } from "@/lib/auth/admin";
import {
  getRolesForUser,
  getUserById,
  setRolesForUser,
  setUserRolesLocked,
} from "@/lib/db/queries";
import { ChatbotError } from "@/lib/errors";

const patchUserSchema = z.object({
  roleCodes: z.array(z.string().min(1).max(128)).optional(),
  rolesLocked: z.boolean().optional(),
});

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requirePlatformAdmin();
    const { id } = await params;
    const userId = Number(id);
    if (Number.isNaN(userId)) {
      return new ChatbotError(
        "bad_request:api",
        "Invalid user id"
      ).toResponse();
    }
    const target = await getUserById(userId);
    if (!target) {
      return new ChatbotError("not_found:api", "User not found").toResponse();
    }
    const roleCodes = await getRolesForUser(userId);
    return Response.json({ user: target, roleCodes });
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
    const userId = Number(id);
    if (Number.isNaN(userId)) {
      return new ChatbotError(
        "bad_request:api",
        "Invalid user id"
      ).toResponse();
    }

    const target = await getUserById(userId);
    if (!target) {
      return new ChatbotError("not_found:api", "User not found").toResponse();
    }

    const body = (await request.json()) as unknown;
    const parsed = patchUserSchema.safeParse(body);
    if (!parsed.success) {
      return new ChatbotError(
        "bad_request:api",
        parsed.error.issues.map((i) => i.message).join("; ")
      ).toResponse();
    }

    if (parsed.data.roleCodes !== undefined) {
      await setRolesForUser(userId, parsed.data.roleCodes);
    }
    if (parsed.data.rolesLocked !== undefined) {
      await setUserRolesLocked(userId, parsed.data.rolesLocked);
    }

    const refreshed = await getUserById(userId);
    const roleCodes = await getRolesForUser(userId);
    return Response.json({ user: refreshed, roleCodes });
  } catch (error) {
    if (error instanceof ChatbotError) {
      return error.toResponse();
    }
    throw error;
  }
}
