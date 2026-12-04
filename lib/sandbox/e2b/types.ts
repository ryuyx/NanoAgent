/**
 * Structural subset of the E2B SDK that this adapter uses. Declaring it
 * locally (instead of importing the SDK types) keeps the adapter testable with
 * fakes and keeps a missing optional package from breaking compilation.
 */

export type E2bCommandResult = {
  stdout?: string | null;
  stderr?: string | null;
  exitCode: number;
};

export type E2bSandboxLike = {
  readonly sandboxId: string;
  commands: {
    run(
      command: string,
      opts?: { timeoutMs?: number; requestTimeoutMs?: number }
    ): Promise<E2bCommandResult>;
  };
  files: {
    write(
      files: Array<{ path: string; data: string | Buffer | Uint8Array }>
    ): Promise<unknown>;
  };
  setTimeout(timeoutMs: number): Promise<void>;
  kill(): Promise<boolean>;
};

export type E2bCreateOpts = {
  apiKey?: string;
  domain?: string;
  template?: string;
  timeoutMs?: number;
  envs?: Record<string, string>;
  metadata?: Record<string, string>;
};

export type E2bClientLike = {
  create(opts: E2bCreateOpts): Promise<E2bSandboxLike>;
};
