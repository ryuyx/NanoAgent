import "server-only";

import { ChatbotError } from "@/lib/errors";
import {
  countRecentGuestIps,
  createGuestUser,
  getUserByGuestToken,
  recordGuestIp,
} from "@/lib/db/queries";
import type { User } from "@/lib/db/schema";
import { hashIp, resolveGuestMaxPerIpPerDay } from "./guest-identity";

export {
  GUEST_COOKIE_MAX_AGE,
  GUEST_COOKIE_NAME,
  GUEST_MESSAGE_LIMIT,
  createGuestToken,
  hashIp,
  isGuest,
  resolveGuestMaxPerIpPerDay,
} from "./guest-identity";

export async function resolveGuestUser(token: string): Promise<User | null> {
  if (!token) {
    return null;
  }
  const [row] = await getUserByGuestToken(token);
  return row ?? null;
}

/**
 * Resolve the guest user for `token`, creating the anonymous identity when it
 * does not exist yet. Fresh identities are rate limited per IP so clearing the
 * cookie does not mint unlimited trials; `GUEST_MAX_PER_IP_PER_DAY=0` disables
 * that cap.
 */
export async function provisionGuestUser(
  token: string,
  ip: string | undefined
): Promise<User> {
  const existing = await resolveGuestUser(token);
  if (existing) {
    return existing;
  }

  const maxPerIpPerDay = resolveGuestMaxPerIpPerDay();
  if (ip && maxPerIpPerDay > 0) {
    const recent = await countRecentGuestIps(hashIp(ip), 24);
    if (recent >= maxPerIpPerDay) {
      throw new ChatbotError(
        "rate_limit:auth",
        "Too many guest identities from this address"
      );
    }
  }

  const created = await createGuestUser({ token });
  if (ip) {
    await recordGuestIp({ ipHash: hashIp(ip), userId: created.id });
  }
  return created;
}
