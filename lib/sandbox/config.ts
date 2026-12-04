/**
 * Provider-neutral sandbox tuning (no `server-only` so adapters and unit
 * tests can import it — it reads only numeric env vars, nothing secret). Vendor-specific modules (e2b/,
 * opensandbox/) read their lifetimes from here so a deployment only has to
 * set one set of variables.
 *
 * Every value is read through `intFromEnv`, which falls back when the env var
 * is unset, non-numeric, or not positive.
 */

function intFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

/** First env var that parses, so `SANDBOX_*` can fall back to `OPENSANDBOX_*`. */
function intFromEnvAny(names: string[], fallback: number): number {
  for (const name of names) {
    if (process.env[name]) return intFromEnv(name, fallback);
  }
  return fallback;
}

/**
 * Absolute sandbox lifetime (seconds). The manager renews it on activity, so
 * an active chat outlives the initial window.
 */
export const SANDBOX_TIMEOUT_SECONDS = intFromEnvAny(
  ["SANDBOX_TIMEOUT_SECONDS", "OPENSANDBOX_TIMEOUT_SECONDS"],
  60 * 60 // 1 hour
);

/** Internal pool idle TTL before a sandbox is proactively killed (ms). */
export const SANDBOX_IDLE_TTL_MS =
  intFromEnvAny(
    ["SANDBOX_IDLE_TIMEOUT_SECONDS", "OPENSANDBOX_IDLE_TIMEOUT_SECONDS"],
    30 * 60
  ) * 1000; // 30 minutes

/** Minimum interval between lifetime renewals (ms). */
export const SANDBOX_RENEW_INTERVAL_MS =
  intFromEnvAny(
    ["SANDBOX_RENEW_INTERVAL_SECONDS", "OPENSANDBOX_RENEW_INTERVAL_SECONDS"],
    60
  ) * 1000; // 1 minute

/**
 * Upper bound for a *single* command (ms). E2B's own default is 60s, which is
 * far too low for pip installs and data jobs, so the manager always passes
 * this explicitly.
 */
export const SANDBOX_COMMAND_TIMEOUT_MS =
  intFromEnv("SANDBOX_COMMAND_TIMEOUT_SECONDS", 10 * 60) * 1000; // 10 minutes
