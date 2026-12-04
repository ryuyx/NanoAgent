import "server-only";

import { auth } from "@/app/(auth)/auth";
import { resolveEntitlements } from "@/lib/ai/entitlements";
import { getKnownSkillNames } from "@/lib/ai/skills/loader";
import { ChatbotError } from "@/lib/errors";

/**
 * Ensure the current session belongs to a platform admin. Throws a
 * `forbidden:auth` ChatbotError (HTTP 403) if not. Use in admin route
 * handlers and server components.
 */
export async function requirePlatformAdmin(): Promise<{
  userId: number;
  roles: string[];
}> {
  const session = await auth();
  if (!session?.user) {
    throw new ChatbotError("unauthorized:auth", "Sign in required");
  }

  const { isAdmin } = await resolveEntitlements(
    session.user.roles ?? [],
    [...getKnownSkillNames()]
  );

  if (!isAdmin) {
    throw new ChatbotError("forbidden:auth", "Platform admin required");
  }

  return {
    userId: Number(session.user.id),
    roles: session.user.roles ?? [],
  };
}
