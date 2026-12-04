/**
 * Pure helper behind the guest IP ledger query. It lives outside
 * `lib/db/queries.ts` because that module opens a MySQL pool at import time,
 * which makes it unusable from a unit test without a real database URL.
 */
export function buildRecentGuestIpWhere(
  ipHash: string,
  withinHours: number
): { ipHash: string; cutoff: Date } {
  const hours =
    Number.isFinite(withinHours) && withinHours > 0 ? withinHours : 0;
  return { ipHash, cutoff: new Date(Date.now() - hours * 60 * 60 * 1000) };
}
