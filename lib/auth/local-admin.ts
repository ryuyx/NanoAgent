import "server-only";

import { timingSafeEqual } from "node:crypto";
import { compareSync } from "bcrypt-ts";

/**
 * The local administrator is configured entirely through environment
 * variables, so an open-source deployment needs no user database bootstrapping
 * to reach `/admin`. Both an email and one of the two password forms are
 * required; otherwise the `local` provider is not registered at all.
 */
export function isLocalAdminEnabled(): boolean {
  const email = process.env.ADMIN_EMAIL?.trim();
  if (!email) {
    return false;
  }
  return Boolean(
    process.env.ADMIN_PASSWORD_HASH?.trim() || process.env.ADMIN_PASSWORD?.trim()
  );
}

export function isAdminEmail(email: string): boolean {
  const configured = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  return Boolean(configured) && email.trim().toLowerCase() === configured;
}

/**
 * Verify a submitted admin password. A bcrypt hash (`ADMIN_PASSWORD_HASH`) is
 * preferred; plaintext `ADMIN_PASSWORD` is compared in constant time. Fails
 * closed when neither is configured.
 */
export function verifyAdminPassword(password: string): boolean {
  const hash = process.env.ADMIN_PASSWORD_HASH?.trim();
  if (hash) {
    return compareSync(password, hash);
  }
  const plain = process.env.ADMIN_PASSWORD;
  if (!plain) {
    return false;
  }
  const submitted = Buffer.from(password);
  const expected = Buffer.from(plain);
  if (submitted.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(submitted, expected);
}
