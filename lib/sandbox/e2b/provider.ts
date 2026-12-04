import { SANDBOX_COMMAND_TIMEOUT_MS, SANDBOX_TIMEOUT_SECONDS } from "../config";
import type {
  CommandResult,
  SandboxInstance,
  SandboxProvider,
} from "../provider";
import { e2bDomain, e2bTemplate, isE2bConfigured } from "./config";
import type { E2bClientLike, E2bCreateOpts, E2bSandboxLike } from "./types";

/**
 * E2B throws `CommandExitError` when a command exits non-zero; the SDK error
 * carries the full result. We treat that as a normal `CommandResult`, because
 * the tool layer already branches on the exit code.
 */
function resultFromExitError(err: unknown): CommandResult | null {
  if (!err || typeof err !== "object") return null;
  const name = (err as { name?: unknown }).name;
  if (name !== "CommandExitError") return null;
  const result = (err as { result?: unknown }).result;
  if (!result || typeof result !== "object") return null;
  const r = result as {
    stdout?: unknown;
    stderr?: unknown;
    exitCode?: unknown;
  };
  if (typeof r.exitCode !== "number") return null;
  return {
    stdout: typeof r.stdout === "string" ? r.stdout : "",
    stderr: typeof r.stderr === "string" ? r.stderr : "",
    exitCode: r.exitCode,
  };
}

const STALE_ERROR_NAMES = new Set([
  "SandboxNotFoundError",
  "SandboxNotRunningError",
  "SandboxUnreachableError",
  "GuestUnresponsiveError",
]);

// Transport failures are disambiguated by the typed error names above; a bare
// "upload failed" message is ambiguous (it can be a transient filesystem hiccup
// on a live sandbox), so it is deliberately not treated as stale.
const STALE_MESSAGE_HINTS = ["econnreset", "connection refused"];

function errorName(err: unknown): string | undefined {
  if (!err || typeof err !== "object") return undefined;
  const name = (err as { name?: unknown }).name;
  return typeof name === "string" ? name : undefined;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (
    err &&
    typeof err === "object" &&
    typeof (err as { message?: unknown }).message === "string"
  ) {
    return (err as { message: string }).message;
  }
  return String(err);
}

function wrapError(err: unknown): Error {
  const name = errorName(err);
  const message = errorMessage(err);
  const wrapped = new Error(name ? `${name}: ${message}` : message);
  if (name) wrapped.name = name;
  wrapped.cause = err;
  return wrapped;
}

function wrapInstance(sbx: E2bSandboxLike): SandboxInstance {
  return {
    id: sbx.sandboxId,
    async runCommand(command, opts) {
      const timeoutMs = opts?.timeoutMs ?? SANDBOX_COMMAND_TIMEOUT_MS;
      try {
        const r = await sbx.commands.run(command, {
          timeoutMs,
          requestTimeoutMs: timeoutMs,
        });
        return {
          stdout: r.stdout ?? "",
          stderr: r.stderr ?? "",
          exitCode: typeof r.exitCode === "number" ? r.exitCode : null,
        };
      } catch (err) {
        const exitResult = resultFromExitError(err);
        if (exitResult) return exitResult;
        throw wrapError(err);
      }
    },
    async writeFiles(files) {
      await sbx.files.write(files);
    },
    async renew(timeoutMs) {
      await sbx.setTimeout(timeoutMs);
    },
    async kill() {
      try {
        await sbx.kill();
      } catch (err) {
        // An already-expired / already-gone sandbox is not a failure.
        if (STALE_ERROR_NAMES.has(errorName(err) ?? "")) return;
        const message = errorMessage(err).toLowerCase();
        if (message.includes("not found")) return;
        throw wrapError(err);
      }
    },
  };
}

/** Build a provider backed by an E2B client (injected for tests). */
export function createE2bProvider(client: E2bClientLike): SandboxProvider {
  return {
    id: "e2b",
    isConfigured: isE2bConfigured,
    async createSandbox(chatId) {
      if (!isE2bConfigured()) {
        throw new Error(
          "E2B is not configured. Set E2B_API_KEY in your environment."
        );
      }
      const opts: E2bCreateOpts = {
        apiKey: process.env.E2B_API_KEY?.trim(),
        domain: e2bDomain(),
        template: e2bTemplate(),
        timeoutMs: SANDBOX_TIMEOUT_SECONDS * 1000,
        metadata: { chatId },
      };
      const sbx = await client.create(opts);
      return wrapInstance(sbx);
    },
    isStale(err) {
      const name = errorName(err);
      if (name === "CommandExitError" || name === "TimeoutError") return false;
      if (name && STALE_ERROR_NAMES.has(name)) return true;
      const message = errorMessage(err).toLowerCase();
      return STALE_MESSAGE_HINTS.some((hint) => message.includes(hint));
    },
    wrapError,
  };
}

/**
 * Lazily import the real SDK on first sandbox creation, so a deployment that
 * only runs OpenSandbox never needs the `e2b` package installed.
 */
const lazyClient: E2bClientLike = {
  async create(opts) {
    const mod = (await import("e2b")) as unknown as {
      Sandbox: { create(o: E2bCreateOpts): Promise<E2bSandboxLike> };
    };
    return mod.Sandbox.create(opts);
  },
};

/** The process-wide E2B provider. */
export const e2bProvider: SandboxProvider = createE2bProvider(lazyClient);
