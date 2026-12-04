/**
 * OpenSandbox backend adapter.
 *
 * The SDK is imported lazily and its shape is declared structurally, so a
 * deployment that only runs E2B never needs `@alibaba-group/opensandbox`
 * installed (it lives in `optionalDependencies`).
 */

import type {
  CommandResult,
  SandboxInstance,
  SandboxProvider,
} from "../provider";
import {
  createConnectionConfig,
  isOpensandboxConfigured,
  OPENSANDBOX_IMAGE,
  type OpensandboxConnectionOptions,
  SANDBOX_TIMEOUT_SECONDS,
} from "./config";

type LogLine = { text: string };

export type OpensandboxSandboxLike = {
  readonly id: string;
  commands: {
    run(
      command: string,
      opts?: { timeoutSeconds?: number }
    ): Promise<{
      exitCode: number | null;
      logs: { stdout?: LogLine[]; stderr?: LogLine[] };
    }>;
  };
  files: {
    writeFiles(
      files: Array<{ path: string; data: string | Buffer; mode?: number }>
    ): Promise<unknown>;
  };
  renew(timeoutSeconds: number): Promise<void>;
  kill(): Promise<void>;
  close?(): Promise<void>;
};

export type OpensandboxSdkLike = {
  Sandbox: {
    create(opts: Record<string, unknown>): Promise<OpensandboxSandboxLike>;
  };
  ConnectionConfig: new (opts: OpensandboxConnectionOptions) => unknown;
};

const STALE_CODE_NAMES = new Set([
  "UNEXPECTED_RESPONSE",
  "CONNECTION_REFUSED",
  "UNHEALTHY",
  "READY_TIMEOUT",
  "INTERNAL_UNKNOWN_ERROR",
  "EXPIRED",
  "NOT_FOUND",
]);

const STALE_MESSAGE_HINTS = ["unexpected_response", "connection refused"];

/**
 * The actionable error code.
 *
 * Real SDK errors (`SandboxException` / `SandboxApiException`) carry it in
 * `err.error.code` while `err.name` is only the class name, so the nested code
 * must win. Errors we already wrapped carry their code in `name`.
 */
function errorCode(err: unknown): string | undefined {
  if (!err || typeof err !== "object") return undefined;
  const nested = (err as { error?: { code?: unknown } }).error;
  if (nested && typeof nested.code === "string" && nested.code.length > 0) {
    return nested.code;
  }
  const direct = (err as { name?: unknown }).name;
  if (typeof direct === "string" && direct !== "Error") return direct;
  return undefined;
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
  const code = errorCode(err);
  const message = errorMessage(err);
  const wrapped = new Error(
    code ? `Sandbox error [${code}]: ${message}` : message
  );
  // Preserve the code on `name` too: once the SDK error is wrapped, the nested
  // `error.code` is gone, and `isStale` must still classify it correctly.
  if (code) wrapped.name = code;
  wrapped.cause = err;
  return wrapped;
}

function joinLogs(lines: LogLine[] | undefined): string {
  return (lines ?? []).map((line) => line.text).join("\n");
}

function wrapInstance(sbx: OpensandboxSandboxLike): SandboxInstance {
  return {
    id: sbx.id,
    async runCommand(command, opts): Promise<CommandResult> {
      try {
        const result = await sbx.commands.run(
          command,
          opts?.timeoutMs
            ? { timeoutSeconds: Math.max(1, Math.ceil(opts.timeoutMs / 1000)) }
            : undefined
        );
        return {
          stdout: joinLogs(result.logs?.stdout),
          stderr: joinLogs(result.logs?.stderr),
          exitCode: result.exitCode ?? null,
        };
      } catch (err) {
        throw wrapError(err);
      }
    },
    async writeFiles(files) {
      // Unlike E2B, OpenSandbox's writeFiles does not reliably create parent
      // directories, and skill files land in nested paths under /skills/<n>/.
      const dirs = new Set(
        files.map((f) => f.path.slice(0, f.path.lastIndexOf("/")))
      );
      for (const dir of dirs) {
        if (!dir) continue;
        try {
          await sbx.commands.run(`mkdir -p ${JSON.stringify(dir)}`);
        } catch {
          // Best-effort; the write below surfaces the real error.
        }
      }
      await sbx.files.writeFiles(
        files.map((f) => ({ path: f.path, data: f.data }))
      );
    },
    async renew(timeoutMs) {
      await sbx.renew(Math.floor(timeoutMs / 1000));
    },
    async kill() {
      try {
        await sbx.kill();
      } catch (err) {
        // A sandbox that already expired is not a failure.
        const message = errorMessage(err).toLowerCase();
        if (!message.includes("expired") && !message.includes("not found")) {
          throw wrapError(err);
        }
      }
      try {
        await sbx.close?.();
      } catch {
        // Connection may already be gone; nothing to do.
      }
    },
  };
}

/** Build an OpenSandbox provider from an injected SDK (tests pass a fake). */
export function createOpensandboxProvider(
  sdk: OpensandboxSdkLike
): SandboxProvider {
  return {
    id: "opensandbox",
    isConfigured: isOpensandboxConfigured,
    async createSandbox() {
      if (!isOpensandboxConfigured()) {
        throw new Error(
          "OpenSandbox is not configured. Set OPENSANDBOX_DOMAIN in your environment."
        );
      }
      const config = new sdk.ConnectionConfig(createConnectionConfig());
      const sbx = await sdk.Sandbox.create({
        connectionConfig: config,
        image: OPENSANDBOX_IMAGE,
        timeoutSeconds: SANDBOX_TIMEOUT_SECONDS,
      });
      return wrapInstance(sbx);
    },
    isStale(err) {
      const code = errorCode(err);
      if (code && STALE_CODE_NAMES.has(code)) return true;
      const message = errorMessage(err).toLowerCase();
      return STALE_MESSAGE_HINTS.some((hint) => message.includes(hint));
    },
    wrapError,
  };
}

/** Load the real SDK on first use; throws a clear error if it is missing. */
async function loadSdk(): Promise<OpensandboxSdkLike> {
  try {
    const mod = (await import(
      "@alibaba-group/opensandbox"
    )) as unknown as OpensandboxSdkLike;
    return mod;
  } catch (err) {
    throw new Error(
      "OpenSandbox provider selected but @alibaba-group/opensandbox is not installed. " +
        "Install it, or set SANDBOX_PROVIDER=e2b.",
      { cause: err }
    );
  }
}

let cached: Promise<SandboxProvider> | null = null;

/** The process-wide OpenSandbox provider, resolved on first use. */
export function getOpensandboxProvider(): Promise<SandboxProvider> {
  cached ??= loadSdk().then((sdk) => createOpensandboxProvider(sdk));
  return cached;
}
