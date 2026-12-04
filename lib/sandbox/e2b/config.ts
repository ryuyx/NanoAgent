/**
 * E2B backend configuration.
 *
 * Deliberately free of `server-only` so the adapter can be unit tested and so
 * `provider-select.ts` shares the same notion of "configured".
 */

/** Template name/ID to start sandboxes from. `base` ships with E2B. */
export function e2bTemplate(): string {
  return process.env.E2B_TEMPLATE?.trim() || "base";
}

/** True when the E2B API key is present. */
export function isE2bConfigured(): boolean {
  const key = process.env.E2B_API_KEY;
  return Boolean(key && key.trim().length > 0);
}

/** Optional self-hosted / regional E2B domain (e.g. `sandbox.example.com`). */
export function e2bDomain(): string | undefined {
  const domain = process.env.E2B_DOMAIN?.trim();
  return domain || undefined;
}
