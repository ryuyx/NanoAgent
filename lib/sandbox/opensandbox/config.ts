/**
 * OpenSandbox backend configuration.
 *
 * No `server-only` and no SDK import here: the adapter loads
 * `@alibaba-group/opensandbox` lazily (it is an optional dependency). This
 * module only reads env vars and shapes the connection options.
 */

export const OPENSANDBOX_IMAGE =
  process.env.OPENSANDBOX_IMAGE ?? "python:3.11";

// Shared sandbox lifetimes are read from the provider-neutral config so
// deployments only set one set of variables.
export {
  SANDBOX_IDLE_TTL_MS,
  SANDBOX_RENEW_INTERVAL_MS,
  SANDBOX_TIMEOUT_SECONDS,
} from "../config";

export type OpensandboxConnectionOptions = {
  domain: string;
  protocol: "http" | "https";
  apiKey: string;
  requestTimeoutSeconds: number;
  useServerProxy: true;
};

/**
 * Read connection options from the environment.
 *
 * Required:
 *   OPENSANDBOX_DOMAIN   — host[:port], e.g. "sandbox.example.com:8080"
 * Optional:
 *   OPENSANDBOX_PROTOCOL — "http" | "https", default "http"
 *   OPENSANDBOX_API_KEY  — API key for authenticated deployments
 *   OPENSANDBOX_REQUEST_TIMEOUT_SECONDS — request timeout, default 300
 */
export function createConnectionConfig(): OpensandboxConnectionOptions {
  const domain = process.env.OPENSANDBOX_DOMAIN;
  if (!domain || /\s/.test(domain)) {
    throw new Error(
      "OPENSANDBOX_DOMAIN is not set or invalid. " +
        'Set it to "host[:port]", e.g. "sandbox.example.com:8080".'
    );
  }

  const protocol = (process.env.OPENSANDBOX_PROTOCOL ?? "http") as
    | "http"
    | "https";
  if (!["http", "https"].includes(protocol)) {
    throw new Error(
      `OPENSANDBOX_PROTOCOL must be "http" or "https", got "${protocol}".`
    );
  }

  const requestTimeoutSeconds = Number(
    process.env.OPENSANDBOX_REQUEST_TIMEOUT_SECONDS ?? 300
  );

  return {
    domain,
    protocol,
    apiKey: process.env.OPENSANDBOX_API_KEY ?? "",
    requestTimeoutSeconds,
    useServerProxy: true,
  };
}

/** True when OPENSANDBOX_DOMAIN is set to something usable. */
export function isOpensandboxConfigured(): boolean {
  const domain = process.env.OPENSANDBOX_DOMAIN;
  return Boolean(domain && !/\s/.test(domain));
}
