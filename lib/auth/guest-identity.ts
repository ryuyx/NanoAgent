/**
 * Guest identity primitives that hold no database handle. Kept separate from
 * `lib/auth/guest.ts` because that module imports `lib/db/queries`, which opens
 * a MySQL pool at import time and therefore cannot be loaded by a unit test
 * without a live `MYSQL_URL`.
 */
import { createHash, randomBytes } from "node:crypto";

export const GUEST_COOKIE_NAME = "guest_id";
export const GUEST_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

export const GUEST_MESSAGE_LIMIT = Number(process.env.GUEST_MESSAGE_LIMIT ?? 10);

/**
 * How many fresh guest identities a single IP may mint per day. Read at call
 * time (not import time) so operators can tune it without a rebuild. Test runs
 * disable the cap entirely: Playwright opens a fresh browser context per test,
 * so every case looks like a new IP-identical visitor and the 4th one would hit
 * the login page instead of the app.
 */
export function resolveGuestMaxPerIpPerDay(): number {
  if (isPlaywrightRun()) {
    return 0;
  }
  return Number(process.env.GUEST_MAX_PER_IP_PER_DAY ?? 3);
}

function isPlaywrightRun(): boolean {
  return Boolean(
    process.env.PLAYWRIGHT ||
      process.env.PLAYWRIGHT_TEST_BASE_URL ||
      process.env.CI_PLAYWRIGHT
  );
}

export function createGuestToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashIp(ip: string): string {
  const salt = process.env.AUTH_SECRET ?? "";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}

export function isGuest(
  user: { isGuest?: boolean } | null | undefined
): boolean {
  return Boolean(user?.isGuest);
}
