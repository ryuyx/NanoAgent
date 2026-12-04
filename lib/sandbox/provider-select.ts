/**
 * Provider auto-selection.
 *
 * Kept free of `server-only` so it can be unit tested without a Next.js
 * runtime. Resolution order (first match wins):
 *
 *   1. `SANDBOX_PROVIDER` set explicitly
 *   2. `E2B_API_KEY` present            → e2b
 *   3. `OPENSANDBOX_DOMAIN` present     → opensandbox
 *   4. nothing                          → e2b (will fail with a clear error)
 *
 * Rule 3 is what keeps internal deployments that only ever set
 * `OPENSANDBOX_*` working after the code upgrade, with no env change.
 */
import type { SandboxProviderId } from "./provider";

const has = (value: string | undefined): boolean =>
  Boolean(value && value.trim().length > 0);

export function resolveProviderId(
  env: NodeJS.ProcessEnv = process.env
): SandboxProviderId {
  const explicit = env.SANDBOX_PROVIDER?.trim().toLowerCase();
  if (explicit === "e2b" || explicit === "opensandbox") {
    return explicit;
  }
  if (has(env.E2B_API_KEY)) {
    return "e2b";
  }
  if (has(env.OPENSANDBOX_DOMAIN)) {
    return "opensandbox";
  }
  return "e2b";
}
