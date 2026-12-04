import { auth } from "@/app/(auth)/auth";
import { resolveEntitlements } from "@/lib/ai/entitlements";
import { getKnownSkillNames } from "@/lib/ai/skills/loader";

export type PermissionsResponse = {
  roles: string[];
  allowedTools: string[];
  allowedSkills: string[];
  isAdmin: boolean;
};
// Returns the permission set (allowed tools + skills + platform-admin flag)
// for the currently authenticated user, derived from the union of all their
// roles in the idp_ai_role directory. The client uses this to hide
// tools/skills the user cannot invoke and to show/hide the admin entry. This
// is informational only — the /api/chat route applies the same entitlements
// server-side as the authoritative enforcement point.
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { allowedTools, allowedSkills, isAdmin } =
    await resolveEntitlements(session.user.roles ?? [], [
      ...getKnownSkillNames(),
    ]);
  return Response.json({
    roles: session.user.roles ?? [],
    allowedTools: [...allowedTools],
    allowedSkills: [...allowedSkills],
    isAdmin,
  } satisfies PermissionsResponse);
}
