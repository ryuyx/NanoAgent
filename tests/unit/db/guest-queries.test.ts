import assert from "node:assert/strict";
import test from "node:test";

// These tests pin the pure SQL-shaping helpers; DB-backed ones run under e2e.
// The helper lives in its own module because `lib/db/queries.ts` opens a
// MySQL pool at import time, which a unit test cannot do without a real URL.
import { buildRecentGuestIpWhere } from "../../../lib/db/guest-ip-where";

test("buildRecentGuestIpWhere produces a cutoff in the past", () => {
  const before = Date.now();
  const { cutoff } = buildRecentGuestIpWhere("abc", 24);
  assert.equal(cutoff instanceof Date, true);
  const ageMs = Date.now() - cutoff.getTime();
  assert.ok(ageMs >= 24 * 3600 * 1000 - 5000);
  assert.ok(ageMs <= 24 * 3600 * 1000 + 5000);
  assert.ok(before <= Date.now());
});

test("buildRecentGuestIpWhere clamps non-positive hours to zero", () => {
  const { cutoff } = buildRecentGuestIpWhere("abc", -5);
  assert.ok(Date.now() - cutoff.getTime() < 5000);
});
