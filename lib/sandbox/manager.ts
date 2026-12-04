import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { getActiveSkillScriptFiles } from "@/lib/ai/skills/loader";
import { getStorageConfig, isS3StorageEnabled } from "@/lib/storage/config";
import {
  objectKey,
  s3DeleteObject,
  s3GetObject,
  s3ListObjects,
  s3PutObject,
} from "@/lib/storage/s3";
import { contentTypeFromPath } from "@/lib/storage/workspace";
import { logger } from "@/lib/utils/logger";
import {
  SANDBOX_COMMAND_TIMEOUT_MS,
  SANDBOX_IDLE_TTL_MS,
  SANDBOX_RENEW_INTERVAL_MS,
  SANDBOX_TIMEOUT_SECONDS,
} from "./config";
import { e2bProvider } from "./e2b";
import { getOpensandboxProvider, isOpensandboxConfigured } from "./opensandbox";
import type { SandboxInstance, SandboxProvider } from "./provider";
import { resolveProviderId } from "./provider-select";

// ============================================================================
// Types
// ============================================================================

export type CommandResult = import("./provider").CommandResult;

export type RunCommandOptions = {
  /** Bound for this single command. Defaults to SANDBOX_COMMAND_TIMEOUT_MS. */
  timeoutMs?: number;
  /**
   * Scan the command for `python -c "import x"`-style imports and pip-install
   * any third-party packages before running it. Best-effort.
   */
  installFromCommand?: boolean;
};

export type SandboxEntry = {
  instance: SandboxInstance;
  /** Timestamp of last activity (ms since epoch). */
  lastUsedAt: number;
  /** Timer that kills the sandbox after SANDBOX_IDLE_TTL_MS of inactivity. */
  idleTimer: ReturnType<typeof setTimeout>;
  /** Operations currently executing; the idle timer never fires while > 0. */
  inFlight: number;
  /** Timestamp of the last lifetime renewal (ms since epoch). */
  lastRenewAt: number;
  /** Local file abs path → mtime, for delta sync into the sandbox. */
  syncedFiles: Map<string, number>;
  /** Pip packages already installed in this sandbox. */
  installedPackages: Set<string>;
  /** Sandbox path → content hash, so skill/provision uploads are idempotent. */
  provisionedFiles: Map<string, string>;
};

/** Remote base directory inside the sandbox for all workspace files. */
const REMOTE_WORKSPACE = "/workspace";
const REMOTE_SYNC_MAX_FILES = 64;
const REMOTE_SYNC_MAX_FILE_BYTES = 1024 * 1024 * 1024;
const REMOTE_SYNC_MAX_TOTAL_BYTES = 1024 * 1024 * 1024;

/**
 * Prepares /workspace and /skills for the current user. OpenSandbox images may
 * ship those dirs owned by root, and E2B's `base` template does not have
 * /workspace at all (mkdir there needs sudo). Failures are non-fatal: the
 * sandbox may already be usable.
 */
const BOOTSTRAP_COMMAND = [
  "(mkdir -p /workspace /skills &&",
  '  chown -R "$(id -un)":"$(id -gn)" /workspace /skills) 2>/dev/null',
  "|| sudo -n sh -c 'mkdir -p /workspace /skills && chown -R user:user /workspace /skills'",
  "|| true",
].join(" ");

type RemoteChangedFile = { rel: string; data: string };

/** Convert a remote S3 object key to a workspace-relative path (POSIX). */
function relFromKey(key: string, remotePrefix: string): string {
  return key.slice(remotePrefix.length).replace(/\\/g, "/").trim();
}

function contentHash(data: string | Buffer): string {
  return createHash("sha1").update(data).digest("hex");
}

// ============================================================================
// Python package auto-install helpers
// ============================================================================

/** Python 3 standard-library top-level module names (no pip install needed). */
const STDLIB_MODULES = new Set([
  "__future__",
  "__main__",
  "_thread",
  "abc",
  "aifc",
  "argparse",
  "array",
  "ast",
  "asynchat",
  "asyncio",
  "asyncore",
  "atexit",
  "audioop",
  "base64",
  "bdb",
  "binascii",
  "binhex",
  "bisect",
  "builtins",
  "bz2",
  "calendar",
  "cgi",
  "cgitb",
  "chunk",
  "cmath",
  "cmd",
  "code",
  "codecs",
  "codeop",
  "collections",
  "colorsys",
  "compileall",
  "concurrent",
  "configparser",
  "contextlib",
  "contextvars",
  "copy",
  "copyreg",
  "cProfile",
  "csv",
  "ctypes",
  "curses",
  "dataclasses",
  "datetime",
  "dbm",
  "decimal",
  "difflib",
  "dis",
  "doctest",
  "email",
  "encodings",
  "enum",
  "errno",
  "faulthandler",
  "fcntl",
  "filecmp",
  "fileinput",
  "fnmatch",
  "fractions",
  "ftplib",
  "functools",
  "gc",
  "getopt",
  "getpass",
  "gettext",
  "glob",
  "grp",
  "gzip",
  "hashlib",
  "heapq",
  "hmac",
  "html",
  "http",
  "idlelib",
  "imaplib",
  "imghdr",
  "imp",
  "importlib",
  "inspect",
  "io",
  "ipaddress",
  "itertools",
  "json",
  "keyword",
  "lib2to3",
  "linecache",
  "locale",
  "logging",
  "lzma",
  "mailbox",
  "mailcap",
  "marshal",
  "math",
  "mimetypes",
  "mmap",
  "modulefinder",
  "multiprocessing",
  "netrc",
  "nis",
  "nntplib",
  "numbers",
  "operator",
  "optparse",
  "os",
  "ossaudiodev",
  "pathlib",
  "pdb",
  "pickle",
  "pickletools",
  "pipes",
  "pkgutil",
  "platform",
  "plistlib",
  "poplib",
  "posix",
  "posixpath",
  "pprint",
  "profile",
  "pstats",
  "pty",
  "pwd",
  "py_compile",
  "pyclbr",
  "pydoc",
  "queue",
  "quopri",
  "random",
  "re",
  "readline",
  "reprlib",
  "resource",
  "rlcompleter",
  "runpy",
  "sched",
  "secrets",
  "select",
  "selectors",
  "shelve",
  "shlex",
  "shutil",
  "signal",
  "site",
  "smtpd",
  "smtplib",
  "sndhdr",
  "socket",
  "socketserver",
  "spwd",
  "sqlite3",
  "sre_compile",
  "sre_constants",
  "sre_parse",
  "ssl",
  "stat",
  "statistics",
  "string",
  "stringprep",
  "struct",
  "subprocess",
  "sunau",
  "symtable",
  "sys",
  "sysconfig",
  "syslog",
  "tabnanny",
  "tarfile",
  "telnetlib",
  "tempfile",
  "termios",
  "test",
  "textwrap",
  "threading",
  "time",
  "timeit",
  "tkinter",
  "token",
  "tokenize",
  "tomllib",
  "trace",
  "traceback",
  "tracemalloc",
  "tty",
  "turtle",
  "turtledemo",
  "types",
  "typing",
  "unicodedata",
  "unittest",
  "urllib",
  "uu",
  "uuid",
  "venv",
  "warnings",
  "wave",
  "weakref",
  "webbrowser",
  "wsgiref",
  "xdrlib",
  "xml",
  "xmlrpc",
  "zipapp",
  "zipfile",
  "zipimport",
  "zlib",
  "zoneinfo",
]);

/** Maps import-name → pip-package-name for packages where they differ. */
const IMPORT_TO_PIP: Record<string, string> = {
  cv2: "opencv-python",
  PIL: "Pillow",
  sklearn: "scikit-learn",
  skimage: "scikit-image",
  yaml: "PyYAML",
  bs4: "beautifulsoup4",
  dateutil: "python-dateutil",
  dotenv: "python-dotenv",
  attr: "attrs",
  google: "google-cloud",
  wx: "wxPython",
  gi: "PyGObject",
};

/** Extract unique top-level import names from Python source code. */
function extractImportNames(code: string): string[] {
  const pattern = /^\s*(?:import|from)\s+([A-Za-z_][A-Za-z0-9_]*)/gm;
  return [...new Set([...code.matchAll(pattern)].map((m) => m[1]))];
}

/**
 * Extract imports appearing inline in a shell command, e.g.
 * `python -c "import pandas"` or `python - <<'PY'\nimport numpy\nPY`.
 */
function extractImportsFromCommand(command: string): string[] {
  const pattern =
    /(?:^|[;"'\n|&]\s*)(?:import|from)\s+([A-Za-z_][A-Za-z0-9_]*)/gm;
  return [...new Set([...command.matchAll(pattern)].map((m) => m[1]))];
}

/** Default local workspace root (overridable for tests). */
function workspaceRoot(): string {
  return (
    process.env.SANDBOX_WORKSPACE_ROOT ??
    path.join(process.cwd(), "public", "workspace")
  );
}

type ProviderSource = SandboxProvider | Promise<SandboxProvider>;

// ============================================================================
// SandboxManager
// ============================================================================

/**
 * Per-process pool of sandboxes keyed by chatId, written against the
 * vendor-agnostic `SandboxProvider` contract.
 *
 * Lifecycle:
 *   1. getSandbox(chatId)  → creates on first call, reuses thereafter
 *   2. Each call resets the idle timer and (throttled) renews the sandbox
 *      lifetime, so active chats keep their sandbox alive
 *   3. The idle timer never fires while an operation is in flight; after
 *      SANDBOX_IDLE_TTL_MS of true idleness the sandbox is killed + removed
 *   4. releaseSandbox(chatId) tears down immediately
 *
 * Errors reported as stale by the provider evict the entry and retry once on a
 * fresh sandbox, because a lost sandbox must not surface to the user.
 */
export class SandboxManager {
  private readonly sandboxes = new Map<string, SandboxEntry>();
  private readonly providerSource: ProviderSource;
  private resolvedProvider: SandboxProvider | null = null;
  /**
   * Tracks the exact S3 object keys pulled into each sandbox during
   * syncWorkspaceFromS3. The delete-back pass only removes objects in this
   * set — anything the sandbox never pulled is untouchable.
   */
  private readonly pulledS3Keys = new Map<string, Set<string>>();
  /**
   * Skill names requested for each chat. Kept on the manager (not the entry)
   * so a sandbox recreated after a stale eviction is re-provisioned with the
   * same skills before the retried command runs.
   */
  private readonly activeSkills = new Map<string, Set<string>>();
  constructor(provider: ProviderSource) {
    this.providerSource = provider;
  }

  /** Resolve the backend once, then reuse it. */
  private async provider(): Promise<SandboxProvider> {
    if (this.resolvedProvider) return this.resolvedProvider;
    this.resolvedProvider = await this.providerSource;
    return this.resolvedProvider;
  }

  // ── Public API ──────────────────────────────────────────────────────────

  /** Return the sandbox for `chatId`, creating it if needed. */
  getSandbox(chatId: string): Promise<SandboxInstance> {
    const existing = this.sandboxes.get(chatId);
    if (existing) {
      void logger.debug(
        "SandboxManager",
        `Reusing sandbox for chat ${chatId}`,
        {
          sandboxId: existing.instance.id,
        }
      );
      this.resetIdleTimer(chatId, existing);
      this.maybeRenew(chatId, existing);
      return Promise.resolve(existing.instance);
    }
    return this.createSandbox(chatId);
  }

  /** Run a shell command inside the sandbox for `chatId`. */
  async runCommand(
    chatId: string,
    command: string,
    options?: RunCommandOptions
  ): Promise<CommandResult> {
    const t0 = Date.now();
    void logger.info("SandboxManager", `runCommand chat=${chatId}`, {
      command,
    });
    try {
      return await this.doRunCommand(chatId, command, options);
    } catch (err) {
      const provider = await this.provider();
      if (provider.isStale(err)) {
        void logger.warn(
          "SandboxManager",
          `runCommand: sandbox stale for chat ${chatId}, evicting and retrying`,
          { error: String(err) }
        );
        await this.releaseSandbox(chatId);
        const result = await this.doRunCommand(chatId, command, options);
        void logger.debug("SandboxManager", "runCommand done (after retry)", {
          exitCode: result.exitCode,
          totalMs: Date.now() - t0,
        });
        return result;
      }
      throw provider.wrapError(err);
    }
  }

  private async doRunCommand(
    chatId: string,
    command: string,
    options?: RunCommandOptions
  ): Promise<CommandResult> {
    const t0 = Date.now();
    const instance = await this.getSandbox(chatId);
    this.acquire(chatId);
    try {
      await this.syncWorkspace(chatId, instance);
      if (options?.installFromCommand) {
        await this.ensurePackages(
          chatId,
          instance,
          extractImportsFromCommand(command)
        );
      }
      const startedAt = Date.now();
      const result = await this.execCommand(
        instance,
        command,
        options?.timeoutMs
      );
      await this.syncWorkspaceBack(chatId, instance, startedAt);
      void logger.debug("SandboxManager", "runCommand done", {
        exitCode: result.exitCode,
        totalMs: Date.now() - t0,
      });
      return result;
    } finally {
      this.releaseInFlight(chatId);
    }
  }

  /**
   * Sync the chat workspace into the sandbox, write the Python script, and
   * execute it with /workspace as the working directory.
   */
  async runPython(
    chatId: string,
    code: string,
    scriptName = "script.py"
  ): Promise<CommandResult> {
    const t0 = Date.now();
    void logger.info(
      "SandboxManager",
      `runPython chat=${chatId} script=${scriptName}`
    );
    try {
      const result = await this.doRunPython(chatId, code, scriptName);
      void logger.debug("SandboxManager", "runPython total", {
        totalMs: Date.now() - t0,
        exitCode: result.exitCode,
      });
      return result;
    } catch (err) {
      const provider = await this.provider();
      if (provider.isStale(err)) {
        void logger.warn(
          "SandboxManager",
          `runPython: sandbox stale for chat ${chatId}, evicting and retrying`,
          { error: String(err) }
        );
        await this.releaseSandbox(chatId);
        const result = await this.doRunPython(chatId, code, scriptName);
        void logger.debug("SandboxManager", "runPython total (after retry)", {
          totalMs: Date.now() - t0,
          exitCode: result.exitCode,
        });
        return result;
      }
      throw provider.wrapError(err);
    }
  }

  private async doRunPython(
    chatId: string,
    code: string,
    scriptName: string
  ): Promise<CommandResult> {
    const t0 = Date.now();
    const instance = await this.getSandbox(chatId);
    this.acquire(chatId);
    try {
      await this.syncWorkspace(chatId, instance);
      await this.ensurePackages(chatId, instance, extractImportNames(code));
      const remotePath = `${REMOTE_WORKSPACE}/${scriptName}`;
      await instance.writeFiles([{ path: remotePath, data: code }]);
      const startedAt = Date.now();
      const result = await this.execCommand(
        instance,
        `cd ${REMOTE_WORKSPACE} && python ${remotePath}`
      );
      await this.syncWorkspaceBack(chatId, instance, startedAt);
      void logger.info("SandboxManager", "runPython done", {
        exitCode: result.exitCode,
        stdoutLen: result.stdout.length,
        stderrLen: result.stderr.length,
        totalMs: Date.now() - t0,
      });
      return result;
    } finally {
      this.releaseInFlight(chatId);
    }
  }

  /**
   * Write files into the sandbox (skill scripts live outside /workspace).
   * Idempotent per sandbox: unchanged paths are skipped. Best-effort — failures
   * are logged and swallowed so they never break the chat flow.
   */
  async provisionFiles(
    chatId: string,
    files: Array<{ path: string; data: string | Buffer }>
  ): Promise<void> {
    if (files.length === 0) return;
    try {
      const instance = await this.getSandbox(chatId);
      this.acquire(chatId);
      try {
        const entry = this.sandboxes.get(chatId);
        const pending = files.filter((file) => {
          const hash = contentHash(file.data);
          return entry?.provisionedFiles.get(file.path) !== hash;
        });
        if (pending.length === 0) return;
        await instance.writeFiles(
          pending.map((file) => ({ path: file.path, data: file.data }))
        );
        if (entry) {
          for (const file of pending) {
            entry.provisionedFiles.set(file.path, contentHash(file.data));
          }
        }
      } finally {
        this.releaseInFlight(chatId);
      }
      void logger.info(
        "SandboxManager",
        "provisionFiles: wrote files to sandbox",
        { chatId, files: files.map((f) => f.path) }
      );
    } catch (err) {
      void logger.warn("SandboxManager", "provisionFiles failed", {
        chatId,
        error: String(err),
      });
    }
  }

  /**
   * Provision the given skills' files (SKILL.md + scripts + resources +
   * references) into the sandbox. Idempotent per sandbox; a recreated sandbox
   * gets them again because the dedupe set lives on the entry.
   */
  async ensureSkills(
    chatId: string,
    names: string[] | undefined
  ): Promise<void> {
    if (!names || names.length === 0) return;
    // Remember the request first: if the sandbox is lost while the command
    // runs, the replacement must be provisioned with these same skills.
    this.activeSkills.set(chatId, new Set(names));
    const files = getActiveSkillScriptFiles(names);
    if (files.length === 0) return;
    await this.provisionFiles(chatId, files);
  }

  /** Kill and close the sandbox for `chatId`, removing it from the pool. */
  async releaseSandbox(chatId: string): Promise<void> {
    const entry = this.sandboxes.get(chatId);
    if (!entry) return;

    void logger.info("SandboxManager", `Releasing sandbox for chat ${chatId}`, {
      sandboxId: entry.instance.id,
    });
    clearTimeout(entry.idleTimer);
    this.sandboxes.delete(chatId);
    this.pulledS3Keys.delete(chatId);
    // Deliberately keep `activeSkills`: which skills a chat uses is a property
    // of the chat, not of one sandbox. Keeping it means a sandbox recreated by
    // the stale-retry path (or after an idle eviction) is re-provisioned with
    // the same skills before the next command runs.

    await this.destroySandbox(entry.instance, chatId);
  }

  /** Release all managed sandboxes (e.g. on server shutdown). */
  async releaseAll(): Promise<void> {
    const ids = Array.from(this.sandboxes.keys());
    await Promise.allSettled(ids.map((id) => this.releaseSandbox(id)));
  }

  /** Number of active sandboxes currently in the pool. */
  get activeCount(): number {
    return this.sandboxes.size;
  }

  // ── Private helpers ──────────────────────────────────────────────────────

  private async createSandbox(chatId: string): Promise<SandboxInstance> {
    const provider = await this.provider();
    if (!provider.isConfigured()) {
      throw new Error(
        `Sandbox provider "${provider.id}" is not configured. ` +
          "Set E2B_API_KEY (or OPENSANDBOX_DOMAIN for the OpenSandbox backend)."
      );
    }

    void logger.info("SandboxManager", `Creating sandbox for chat ${chatId}`, {
      provider: provider.id,
    });
    let instance: SandboxInstance;
    try {
      instance = await provider.createSandbox(chatId);
    } catch (err) {
      void logger.error(
        "SandboxManager",
        `Failed to create sandbox for chat ${chatId}`,
        {
          error: String(err),
        }
      );
      throw provider.wrapError(err);
    }

    void logger.info("SandboxManager", `Sandbox created for chat ${chatId}`, {
      sandboxId: instance.id,
    });
    const entry: SandboxEntry = {
      instance,
      lastUsedAt: Date.now(),
      idleTimer: this.makeIdleTimer(chatId),
      inFlight: 0,
      lastRenewAt: Date.now(),
      syncedFiles: new Map(),
      installedPackages: new Set(),
      provisionedFiles: new Map(),
    };
    this.sandboxes.set(chatId, entry);

    await this.ensureBootstrap(chatId, instance);
    await this.reprovisionSkills(chatId, instance);

    return instance;
  }

  /**
   * Re-write skills a chat has already asked for onto a newly created sandbox.
   * Runs on the fresh entry, so `provisionFiles`' per-entry dedupe does not
   * suppress it. Best-effort: skills are also requested by the tools anyway.
   */
  private async reprovisionSkills(
    chatId: string,
    instance: SandboxInstance
  ): Promise<void> {
    const names = this.activeSkills.get(chatId);
    if (!names || names.size === 0) return;
    const files = getActiveSkillScriptFiles([...names]);
    if (files.length === 0) return;
    try {
      await instance.writeFiles(
        files.map((f) => ({ path: f.path, data: f.data }))
      );
      const entry = this.sandboxes.get(chatId);
      if (entry) {
        for (const file of files) {
          entry.provisionedFiles.set(file.path, contentHash(file.data));
        }
      }
      void logger.info(
        "SandboxManager",
        "reprovisionSkills: restored skill files on a new sandbox",
        { chatId, sandboxId: instance.id, files: files.length }
      );
    } catch (err) {
      void logger.warn(
        "SandboxManager",
        "reprovisionSkills failed (non-fatal)",
        {
          chatId,
          sandboxId: instance.id,
          error: String(err),
        }
      );
    }
  }

  /** Best-effort creation of /workspace and /skills with the right owner. */
  private async ensureBootstrap(
    chatId: string,
    instance: SandboxInstance
  ): Promise<void> {
    try {
      await instance.runCommand(BOOTSTRAP_COMMAND);
    } catch (err) {
      void logger.warn("SandboxManager", "ensureBootstrap failed (non-fatal)", {
        chatId,
        sandboxId: instance.id,
        error: String(err),
      });
    }
  }

  private resetIdleTimer(chatId: string, entry: SandboxEntry): void {
    clearTimeout(entry.idleTimer);
    entry.lastUsedAt = Date.now();
    entry.idleTimer = this.makeIdleTimer(chatId);
  }

  /** Mark an operation as started so the idle timer won't kill mid-task. */
  private acquire(chatId: string): void {
    const entry = this.sandboxes.get(chatId);
    if (!entry) return;
    entry.inFlight++;
    this.maybeRenew(chatId, entry);
  }

  /** Mark an operation as finished; restart the idle countdown from now. */
  private releaseInFlight(chatId: string): void {
    const entry = this.sandboxes.get(chatId);
    if (!entry) return;
    entry.inFlight = Math.max(0, entry.inFlight - 1);
    if (entry.inFlight === 0) {
      this.resetIdleTimer(chatId, entry);
    }
  }

  /**
   * Best-effort lifetime renewal, throttled to at most once per
   * SANDBOX_RENEW_INTERVAL_MS. Failures are swallowed — the idle timer still
   * bounds the pool locally.
   */
  private maybeRenew(chatId: string, entry: SandboxEntry): void {
    const now = Date.now();
    if (now - entry.lastRenewAt < SANDBOX_RENEW_INTERVAL_MS) return;
    entry.lastRenewAt = now;
    entry.instance
      .renew(SANDBOX_TIMEOUT_SECONDS * 1000)
      .catch((err: unknown) => {
        void logger.warn("SandboxManager", "sandbox.renew failed", {
          chatId,
          sandboxId: entry.instance.id,
          error: String(err),
        });
      });
  }

  private makeIdleTimer(chatId: string): ReturnType<typeof setTimeout> {
    const timer = setTimeout(() => {
      const entry = this.sandboxes.get(chatId);
      if (!entry) return;
      if (entry.inFlight > 0) {
        void logger.debug(
          "SandboxManager",
          "Idle timer fired but sandbox busy; rescheduling",
          {
            chatId,
            inFlight: entry.inFlight,
          }
        );
        entry.idleTimer = this.makeIdleTimer(chatId);
        return;
      }
      void this.releaseSandbox(chatId).catch((err: unknown) => {
        void logger.warn("SandboxManager", "idle releaseSandbox failed", {
          chatId,
          error: String(err),
        });
      });
    }, SANDBOX_IDLE_TTL_MS);
    // Never keep the process alive just for an idle eviction (tests, CLI).
    timer.unref?.();
    return timer;
  }

  private async destroySandbox(
    instance: SandboxInstance,
    chatId: string
  ): Promise<void> {
    try {
      await instance.kill();
      void logger.info("SandboxManager", "Sandbox killed", {
        sandboxId: instance.id,
        chatId,
      });
    } catch (err) {
      void logger.warn(
        "SandboxManager",
        "sandbox.kill() failed (may have already expired)",
        {
          sandboxId: instance.id,
          error: String(err),
        }
      );
    }
  }

  /** Execute a raw command in an already-obtained sandbox (no sync). */
  private async execCommand(
    instance: SandboxInstance,
    command: string,
    timeoutMs?: number
  ): Promise<CommandResult> {
    const t0 = Date.now();
    void logger.debug("SandboxManager", "execCommand", {
      sandboxId: instance.id,
      command,
    });
    try {
      const result = await instance.runCommand(command, {
        timeoutMs: timeoutMs ?? SANDBOX_COMMAND_TIMEOUT_MS,
      });
      const elapsedMs = Date.now() - t0;
      if (result.exitCode !== 0) {
        void logger.warn(
          "SandboxManager",
          `Command exited with code ${result.exitCode}`,
          { command, stderr: result.stderr.slice(0, 500), elapsedMs }
        );
      }
      void logger.debug("SandboxManager", "execCommand done", {
        elapsedMs,
        exitCode: result.exitCode,
        stdoutLen: result.stdout.length,
      });
      return result;
    } catch (err) {
      void logger.error("SandboxManager", "execCommand failed", {
        command,
        error: String(err),
        elapsedMs: Date.now() - t0,
      });
      throw err;
    }
  }

  /**
   * Delta-sync the local chat workspace to the sandbox (or pull from S3).
   * Remote dir: /workspace/. Only new/changed files are uploaded.
   */
  private async syncWorkspace(
    chatId: string,
    instance: SandboxInstance
  ): Promise<void> {
    const entry = this.sandboxes.get(chatId);
    if (!entry) return;

    if (isS3StorageEnabled()) {
      await this.syncWorkspaceFromS3(chatId, instance);
      return;
    }

    const localBase = path.join(workspaceRoot(), chatId);
    let localFiles: Array<{ abs: string; rel: string }>;
    try {
      localFiles = await this.collectFiles(localBase, "");
    } catch {
      // Workspace dir may not exist yet (no files uploaded).
      return;
    }
    if (localFiles.length === 0) return;

    let totalBytes = 0;
    let hitFileLimit = false;
    const budgeted: Array<{ abs: string; rel: string }> = [];
    for (const f of localFiles) {
      if (budgeted.length >= REMOTE_SYNC_MAX_FILES) {
        hitFileLimit = true;
        break;
      }
      let size = 0;
      try {
        size = (await stat(f.abs)).size;
      } catch {
        continue;
      }
      if (size > REMOTE_SYNC_MAX_FILE_BYTES) continue;
      if (totalBytes + size > REMOTE_SYNC_MAX_TOTAL_BYTES) continue;
      totalBytes += size;
      budgeted.push(f);
    }
    if (hitFileLimit) {
      void logger.warn(
        "SandboxManager",
        "syncWorkspace: file count limit reached, remaining files not synced",
        { chatId, limit: REMOTE_SYNC_MAX_FILES }
      );
    }
    localFiles = budgeted;
    if (localFiles.length === 0) return;

    const toUpload: Array<{
      path: string;
      data: Buffer;
      abs: string;
      mtime: number;
    }> = [];
    await Promise.all(
      localFiles.map(async ({ abs, rel }) => {
        try {
          const { mtimeMs } = await stat(abs);
          if (entry.syncedFiles.get(abs) === mtimeMs) return;
          const data = await readFile(abs);
          toUpload.push({
            path: `${REMOTE_WORKSPACE}/${rel}`,
            data,
            abs,
            mtime: mtimeMs,
          });
        } catch {
          // File disappeared between readdir and readFile.
        }
      })
    );

    if (toUpload.length === 0) {
      void logger.debug(
        "SandboxManager",
        `syncWorkspace: no changes for chat ${chatId}`
      );
      return;
    }

    void logger.info(
      "SandboxManager",
      `syncWorkspace: uploading ${toUpload.length} file(s) to sandbox`,
      { chatId, files: toUpload.map((f) => f.path) }
    );

    await instance.writeFiles(
      toUpload.map(({ path: filePath, data }) => ({ path: filePath, data }))
    );
    for (const f of toUpload) {
      entry.syncedFiles.set(f.abs, f.mtime);
    }
  }

  /** Sync the S3 workspace into the sandbox, keeping a local compat cache. */
  private async syncWorkspaceFromS3(
    chatId: string,
    instance: SandboxInstance
  ): Promise<void> {
    const { prefix } = getStorageConfig();
    const remotePrefix = `${prefix}/${chatId}/`;
    const remoteObjects = await s3ListObjects(remotePrefix);

    const filesToWrite: Array<{ path: string; data: Buffer }> = [];
    let totalBytes = 0;
    const pulledKeys = new Set<string>();
    const skippedOversize: Array<{ rel: string; size: number }> = [];
    let skippedBudget = 0;
    let hitFileLimit = false;
    for (const remote of remoteObjects) {
      if (filesToWrite.length >= REMOTE_SYNC_MAX_FILES) {
        hitFileLimit = true;
        break;
      }
      if (remote.size > REMOTE_SYNC_MAX_FILE_BYTES) {
        skippedOversize.push({
          rel: remote.key.slice(remotePrefix.length),
          size: remote.size,
        });
        continue;
      }
      if (totalBytes + remote.size > REMOTE_SYNC_MAX_TOTAL_BYTES) {
        skippedBudget += 1;
        continue;
      }
      const rel = relFromKey(remote.key, remotePrefix);
      if (!rel || rel.includes("..")) continue;

      const object = await s3GetObject(remote.key);
      if (!object || object.body.length > REMOTE_SYNC_MAX_FILE_BYTES) {
        skippedOversize.push({ rel, size: object?.body.length ?? remote.size });
        continue;
      }

      const body = Buffer.from(object.body);
      filesToWrite.push({
        path: `${REMOTE_WORKSPACE}/${rel}`,
        data: body,
      });
      totalBytes += body.length;
      pulledKeys.add(remote.key);
    }

    this.pulledS3Keys.set(chatId, pulledKeys);

    if (skippedOversize.length > 0) {
      void logger.warn(
        "SandboxManager",
        "syncWorkspace: files skipped, exceed per-file size limit",
        {
          chatId,
          limitBytes: REMOTE_SYNC_MAX_FILE_BYTES,
          files: skippedOversize.slice(0, 10),
        }
      );
    }
    if (skippedBudget > 0) {
      void logger.warn(
        "SandboxManager",
        "syncWorkspace: files skipped, total size budget exceeded",
        {
          chatId,
          count: skippedBudget,
          limitBytes: REMOTE_SYNC_MAX_TOTAL_BYTES,
        }
      );
    }
    if (hitFileLimit) {
      void logger.warn(
        "SandboxManager",
        "syncWorkspace: file count limit reached, remaining files not synced",
        {
          chatId,
          limit: REMOTE_SYNC_MAX_FILES,
        }
      );
    }

    if (filesToWrite.length === 0) {
      void logger.debug(
        "SandboxManager",
        "syncWorkspace: nothing to sync from S3",
        { chatId }
      );
      return;
    }

    await instance.writeFiles(filesToWrite);
    void logger.info(
      "SandboxManager",
      "syncWorkspace: downloaded files from RustFS",
      {
        chatId,
        count: filesToWrite.length,
        totalBytes,
      }
    );
  }

  /** Sync files generated/modified in sandbox /workspace back to storage. */
  private async syncWorkspaceBack(
    chatId: string,
    instance: SandboxInstance,
    sinceEpochMs: number
  ): Promise<void> {
    const localBase = path.join(workspaceRoot(), chatId);
    const useS3 = isS3StorageEnabled();
    const { prefix } = getStorageConfig();
    const remotePrefix = `${prefix}/${chatId}/`;

    const pythonScript = [
      "import base64, json, os",
      `SINCE_MS = ${Math.floor(sinceEpochMs)}`,
      `MAX_FILES = ${REMOTE_SYNC_MAX_FILES}`,
      `MAX_FILE_BYTES = ${REMOTE_SYNC_MAX_FILE_BYTES}`,
      `MAX_TOTAL_BYTES = ${REMOTE_SYNC_MAX_TOTAL_BYTES}`,
      "ROOT = '/workspace'",
      "candidates = []",
      "for dirpath, _, filenames in os.walk(ROOT):",
      "    for name in filenames:",
      "        if name.startswith('__'):",
      "            continue",
      "        file_path = os.path.join(dirpath, name)",
      "        try:",
      "            st = os.stat(file_path)",
      "        except OSError:",
      "            continue",
      "        if st.st_mtime * 1000 < SINCE_MS:",
      "            continue",
      "        rel = os.path.relpath(file_path, ROOT)",
      "        if rel.startswith('..'):",
      "            continue",
      "        if st.st_size <= 0 or st.st_size > MAX_FILE_BYTES:",
      "            continue",
      "        candidates.append((st.st_mtime, rel, file_path, st.st_size))",
      "candidates.sort(key=lambda x: x[0])",
      "out = []",
      "total = 0",
      "for _, rel, file_path, size in candidates:",
      "    if len(out) >= MAX_FILES:",
      "        break",
      "    if total + size > MAX_TOTAL_BYTES:",
      "        continue",
      "    try:",
      "        with open(file_path, 'rb') as f:",
      "            raw = f.read()",
      "    except OSError:",
      "        continue",
      "    if len(raw) == 0 or len(raw) > MAX_FILE_BYTES:",
      "        continue",
      "    out.append({'rel': rel, 'data': base64.b64encode(raw).decode('ascii')})",
      "    total += len(raw)",
      "print(json.dumps(out, ensure_ascii=True))",
    ].join("\n");

    const syncScriptPath = "/tmp/workspace-sync-back.py";
    try {
      await instance.writeFiles([{ path: syncScriptPath, data: pythonScript }]);
    } catch (err) {
      void logger.warn(
        "SandboxManager",
        "syncWorkspaceBack: failed to upload sync script",
        {
          chatId,
          error: String(err),
        }
      );
      return;
    }

    try {
      const result = await this.execCommand(
        instance,
        `python ${syncScriptPath}`
      );
      if (result.exitCode !== 0 || !result.stdout.trim()) {
        void logger.warn(
          "SandboxManager",
          "syncWorkspaceBack: sync script failed or returned empty",
          {
            chatId,
            exitCode: result.exitCode,
            stderr: result.stderr.slice(0, 500),
          }
        );
        return;
      }

      let files: RemoteChangedFile[] = [];
      try {
        const parsed = JSON.parse(result.stdout.trim()) as unknown;
        if (Array.isArray(parsed)) {
          files = parsed.filter(
            (item): item is RemoteChangedFile =>
              typeof item === "object" &&
              item !== null &&
              typeof (item as { rel?: unknown }).rel === "string" &&
              typeof (item as { data?: unknown }).data === "string"
          );
        }
      } catch {
        return;
      }

      if (files.length === 0 && !useS3) return;

      if (files.length > 0 && !useS3) {
        await mkdir(localBase, { recursive: true });
      }
      const entry = this.sandboxes.get(chatId);

      for (const file of files) {
        const rel = file.rel.replace(/\\/g, "/").trim();
        if (
          !rel ||
          rel.includes("..") ||
          rel.split("/").some((segment) => segment.startsWith("__"))
        ) {
          continue;
        }

        const buffer = Buffer.from(file.data, "base64");
        if (buffer.length === 0 || buffer.length > REMOTE_SYNC_MAX_FILE_BYTES) {
          continue;
        }

        if (useS3) {
          await s3PutObject(
            objectKey(prefix, chatId, rel),
            buffer,
            contentTypeFromPath(rel)
          );
        } else {
          const localAbs = path.join(localBase, rel);
          await mkdir(path.dirname(localAbs), { recursive: true });
          await writeFile(localAbs, buffer);
          try {
            const s = await stat(localAbs);
            entry?.syncedFiles.set(localAbs, s.mtimeMs);
          } catch {
            // Ignore stat failure for cache update.
          }
        }
      }

      if (useS3) {
        const pathsResult = await this.execCommand(
          instance,
          `find ${REMOTE_WORKSPACE} -type f ! -name '__*' -printf '%P\\n'`
        );
        if (pathsResult.exitCode === 0) {
          const sandboxPaths = new Set(
            pathsResult.stdout
              .split("\n")
              .map((filePath) => filePath.trim().replace(/\\/g, "/"))
              .filter(
                (filePath) =>
                  filePath &&
                  !filePath.includes("..") &&
                  !filePath
                    .split("/")
                    .some((segment) => segment.startsWith("__"))
              )
          );
          // Only consider objects this sandbox actually pulled; anything not
          // synced in is outside delete-back scope and can never be removed.
          const pulled = this.pulledS3Keys.get(chatId) ?? new Set<string>();
          const remoteObjects = (await s3ListObjects(remotePrefix)).filter(
            ({ key }) =>
              pulled.has(key) &&
              !relFromKey(key, remotePrefix)
                .split("/")
                .some((segment) => segment.startsWith("__"))
          );

          const toDelete: string[] = [];
          let syncedCount = 0;
          let syncedBytes = 0;
          for (const remote of remoteObjects) {
            if (remote.size > REMOTE_SYNC_MAX_FILE_BYTES) continue;
            if (syncedCount >= REMOTE_SYNC_MAX_FILES) break;
            if (syncedBytes + remote.size > REMOTE_SYNC_MAX_TOTAL_BYTES)
              continue;
            syncedCount++;
            syncedBytes += remote.size;

            const rel = relFromKey(remote.key, remotePrefix);
            if (!sandboxPaths.has(rel)) {
              toDelete.push(remote.key);
            }
          }
          await Promise.all(toDelete.map((key) => s3DeleteObject(key)));
          if (toDelete.length > 0) {
            void logger.info(
              "SandboxManager",
              "syncWorkspaceBack: deleted stale objects",
              {
                chatId,
                deleted: toDelete,
              }
            );
          }
        }
      }

      void logger.debug("SandboxManager", "syncWorkspaceBack: done", {
        chatId,
        count: files.length,
      });
    } catch (err) {
      // Do not fail command execution when back-sync is unavailable.
      void logger.warn("SandboxManager", "syncWorkspaceBack failed", {
        chatId,
        error: String(err),
      });
    }
  }

  /**
   * Resolve import names to pip package names and install any not yet present
   * in this sandbox's cache. Best-effort: failures surface naturally in the
   * Python output, so we only warn here.
   */
  private async ensurePackages(
    chatId: string,
    instance: SandboxInstance,
    importNames: string[]
  ): Promise<void> {
    const entry = this.sandboxes.get(chatId);
    if (!entry || importNames.length === 0) return;

    const toInstall: string[] = [];
    for (const importName of importNames) {
      if (STDLIB_MODULES.has(importName)) continue;
      const pipName = IMPORT_TO_PIP[importName] ?? importName;
      if (entry.installedPackages.has(pipName)) continue;
      toInstall.push(pipName);
    }
    if (toInstall.length === 0) return;

    if (toInstall.includes("matplotlib")) {
      await this.ensureCjkFonts(instance);
    }

    void logger.info("SandboxManager", "Installing packages", {
      chatId,
      packages: toInstall,
    });
    const cmd = `pip install ${toInstall.map((p) => `"${p}"`).join(" ")} -q`;
    const result = await this.execCommand(instance, cmd);

    if (result.exitCode !== 0) {
      void logger.warn(
        "SandboxManager",
        `pip install exited with code ${result.exitCode}`,
        { packages: toInstall, stderr: result.stderr.slice(0, 500) }
      );
    } else {
      void logger.info("SandboxManager", "Packages installed", {
        packages: toInstall,
      });
    }

    // Mark as installed even on failure so we never loop on a broken package.
    for (const p of toInstall) {
      entry.installedPackages.add(p);
    }
  }

  /**
   * Best-effort CJK font install so matplotlib charts render Chinese labels.
   * Only attempted when matplotlib is being installed, and only once per
   * sandbox (guarded by the installedPackages cache upstream).
   */
  private async ensureCjkFonts(instance: SandboxInstance): Promise<void> {
    try {
      const result = await instance.runCommand(
        "fc-list | grep -qi 'wqy-microhei' || sudo -n apt-get install -y -qq fonts-wqy-microhei"
      );
      if (result.exitCode !== 0) {
        void logger.warn(
          "SandboxManager",
          "CJK font install unavailable (non-fatal)",
          {
            sandboxId: instance.id,
          }
        );
      }
    } catch (err) {
      void logger.warn(
        "SandboxManager",
        "CJK font install failed (non-fatal)",
        {
          sandboxId: instance.id,
          error: String(err),
        }
      );
    }
  }

  /** Recursively collect all files under `dir`, returning abs + relative paths. */
  private async collectFiles(
    dir: string,
    prefix: string
  ): Promise<Array<{ abs: string; rel: string }>> {
    const entries = await readdir(dir, { withFileTypes: true });
    const results: Array<{ abs: string; rel: string }> = [];
    await Promise.all(
      entries.map(async (dirent) => {
        const abs = path.join(dir, dirent.name);
        const rel = prefix ? `${prefix}/${dirent.name}` : dirent.name;
        if (dirent.isDirectory()) {
          const children = await this.collectFiles(abs, rel);
          results.push(...children);
        } else if (dirent.isFile()) {
          results.push({ abs, rel });
        }
      })
    );
    return results;
  }
}

// ── Process-level singleton ───────────────────────────────────────────────

/** Resolve the configured backend lazily (OpenSandbox loads its SDK async). */
function defaultProvider(): Promise<SandboxProvider> {
  return resolveProviderId() === "opensandbox"
    ? getOpensandboxProvider()
    : Promise.resolve(e2bProvider);
}

/**
 * Global SandboxManager instance shared across all requests in the process.
 * Import and use this directly rather than constructing new instances.
 */
const sandboxManager = new SandboxManager(defaultProvider());

/**
 * True when the selected backend has the env vars it needs. Sync, so it can
 * guard prompt construction without awaiting a sandbox.
 */
function isSandboxConfigured(): boolean {
  return resolveProviderId() === "opensandbox"
    ? isOpensandboxConfigured()
    : Boolean(process.env.E2B_API_KEY?.trim());
}

export { sandboxManager, isSandboxConfigured };
