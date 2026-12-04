/**
 * Vendor-agnostic sandbox contract.
 *
 * `SandboxManager` (pooling, workspace sync, package install, skill
 * provisioning) is written entirely against these types. Each backend
 * (E2B, OpenSandbox) supplies one `SandboxProvider`.
 *
 * Adapter rules:
 * - A command that exits non-zero is NOT an error: return the exit code.
 *   (E2B throws `CommandExitError` for this; the adapter must swallow it.)
 * - A command that exceeds its own timeout IS an error and must propagate,
 *   but must not be reported as `isStale` — the sandbox usually survives.
 */

/** Every backend this codebase knows how to drive. */
export const SANDBOX_PROVIDERS = ["e2b", "opensandbox"] as const;
export type SandboxProviderId = (typeof SANDBOX_PROVIDERS)[number];

export type CommandResult = {
  stdout: string;
  stderr: string;
  exitCode: number | null;
};

export type SandboxInstance = {
  /** Unique id from the backend, used for logging. */
  readonly id: string;
  /**
   * Run a shell command. Non-zero exit is returned, not thrown.
   * `timeoutMs` bounds this single command, not the sandbox lifetime.
   */
  runCommand(
    command: string,
    opts?: { timeoutMs?: number }
  ): Promise<CommandResult>;
  /** Write files; parent directories are created by the backend. */
  writeFiles(
    files: Array<{ path: string; data: string | Buffer }>
  ): Promise<void>;
  /** Extend the sandbox's absolute lifetime. Best-effort. */
  renew(timeoutMs: number): Promise<void>;
  /** Destroy the sandbox. Must not throw when it is already gone. */
  kill(): Promise<void>;
};

export type SandboxProvider = {
  readonly id: SandboxProviderId;
  /** True when the env vars this backend needs are present. */
  isConfigured(): boolean;
  createSandbox(chatId: string): Promise<SandboxInstance>;
  /**
   * True when the error means the sandbox is gone/unreachable, so the
   * manager should evict the entry and retry once on a fresh sandbox.
   * A per-command timeout is NOT stale.
   */
  isStale(err: unknown): boolean;
  /** Normalize a backend error into an `Error` with a readable message. */
  wrapError(err: unknown): Error;
};
