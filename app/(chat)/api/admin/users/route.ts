import { requirePlatformAdmin } from "@/lib/auth/admin";
import { getRolesForUser, listUsers } from "@/lib/db/queries";
import { ChatbotError } from "@/lib/errors";

export async function GET(request: Request) {
  try {
    await requirePlatformAdmin();
    const url = new URL(request.url);
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
    const pageSize = Math.min(
      100,
      Math.max(1, Number(url.searchParams.get("pageSize") ?? "20") || 20)
    );
    const search = url.searchParams.get("search")?.trim() || undefined;
    const offset = (page - 1) * pageSize;

    const { users, total } = await listUsers({
      limit: pageSize,
      offset,
      search,
    });

    // Fetch role codes for each user in parallel.
    const usersWithRoles = await Promise.all(
      users.map(async (u) => ({
        ...u,
        roleCodes: await getRolesForUser(u.id),
      }))
    );

    return Response.json({
      users: usersWithRoles,
      total,
      page,
      pageSize,
    });
  } catch (error) {
    if (error instanceof ChatbotError) {
      return error.toResponse();
    }
    throw error;
  }
}
