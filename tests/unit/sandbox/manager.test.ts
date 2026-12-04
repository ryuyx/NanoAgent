import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { SandboxManager } from "../../../lib/sandbox/manager";
import type {
  CommandResult,
  SandboxInstance,
  SandboxProvider,
} from "../../../lib/sandbox/provider";

type Call = { kind: "run" | "write" | "renew" | "kill"; value: string };

/** The manager's own bootstrap command is not part of what the chat asked for. */
const isBootstrap = (command: string) =>
  command.includes("mkdir -p /workspace /skills");

/** Internal back-sync helper runs after every command. */
const isSyncBack = (command: string) =>
  command.includes("workspace-sync-back.py");

function makeFakeProvider(behavior?: {
  failFirstRun?: boolean;
  runResults?: CommandResult[];
}) {
  const instanceWrites = new Map<string, string[]>();
  const calls: Call[] = [];
  let created = 0;
  let runCount = 0;
  const instances: string[] = [];

  const provider: SandboxProvider = {
    id: "e2b",
    isConfigured: () => true,
    async createSandbox() {
      created += 1;
      const id = `sbx-${created}`;
      instances.push(id);
      const instance: SandboxInstance = {
        id,
        async runCommand(command) {
          calls.push({ kind: "run", value: command });
          if (isBootstrap(command)) {
            return { stdout: "", stderr: "", exitCode: 0 };
          }
          runCount += 1;
          if (behavior?.failFirstRun && runCount === 1) {
            const err = new Error("SandboxNotRunningError");
            err.name = "SandboxNotRunningError";
            throw err;
          }
          const queued = behavior?.runResults?.[runCount - 1];
          return queued ?? { stdout: "", stderr: "", exitCode: 0 };
        },
        async writeFiles(files) {
          const own = instanceWrites.get(id) ?? [];
          for (const f of files) {
            calls.push({ kind: "write", value: f.path });
            own.push(f.path);
          }
          instanceWrites.set(id, own);
        },
        async renew(ms) {
          calls.push({ kind: "renew", value: String(ms) });
        },
        async kill() {
          calls.push({ kind: "kill", value: id });
        },
      };
      return instance;
    },
    isStale(err) {
      return (
        !!err &&
        typeof err === "object" &&
        (err as { name?: unknown }).name === "SandboxNotRunningError"
      );
    },
    wrapError(err) {
      return err instanceof Error ? err : new Error(String(err));
    },
  };

  return {
    provider,
    calls,
    instanceWrites,
    get created() {
      return created;
    },
    instances,
  };
}

/** Point the workspace root at a temp dir so tests never touch the repo. */
async function withWorkspaceRoot<T>(
  fn: (root: string) => Promise<T>
): Promise<T> {
  const root = await mkdtemp(path.join(tmpdir(), "sandbox-manager-"));
  const previous = process.env.SANDBOX_WORKSPACE_ROOT;
  process.env.SANDBOX_WORKSPACE_ROOT = root;
  try {
    return await fn(root);
  } finally {
    if (previous === undefined) {
      delete process.env.SANDBOX_WORKSPACE_ROOT;
    } else {
      process.env.SANDBOX_WORKSPACE_ROOT = previous;
    }
  }
}

test("a chat reuses one sandbox across commands", async () => {
  const fake = makeFakeProvider();
  const manager = new SandboxManager(fake.provider);
  await withWorkspaceRoot(async () => {
    await manager.runCommand("chat-1", "echo a");
    await manager.runCommand("chat-1", "echo b");
    assert.equal(fake.created, 1);
    assert.deepEqual(
      fake.calls
        .filter(
          (c) =>
            c.kind === "run" && !isBootstrap(c.value) && !isSyncBack(c.value)
        )
        .map((c) => c.value),
      ["echo a", "echo b"]
    );
  });
});

test("provisionFiles only uploads new or changed files", async () => {
  const fake = makeFakeProvider();
  const manager = new SandboxManager(fake.provider);
  await withWorkspaceRoot(async () => {
    const files = [
      { path: "/skills/x/SKILL.md", data: "hi" },
      { path: "/skills/x/scripts/a.py", data: "print(1)" },
    ];
    await manager.provisionFiles("chat-1", files);
    await manager.provisionFiles("chat-1", files);
    assert.equal(fake.calls.filter((c) => c.kind === "write").length, 2);

    // Changed content re-uploads only that file.
    await manager.provisionFiles("chat-1", [
      files[0],
      { path: "/skills/x/scripts/a.py", data: "print(2)" },
    ]);
    const writes = fake.calls
      .filter((c) => c.kind === "write")
      .map((c) => c.value);
    assert.deepEqual(writes, [
      "/skills/x/SKILL.md",
      "/skills/x/scripts/a.py",
      "/skills/x/scripts/a.py",
    ]);
  });
});

test("ensureSkills provisions each active skill once", async () => {
  const fake = makeFakeProvider();
  const manager = new SandboxManager(fake.provider);
  await withWorkspaceRoot(async () => {
    // Only the bundled skill exists; getActiveSkillScriptFiles returns its files.
    const skillName = "data-analysis";
    await manager.ensureSkills("chat-1", [skillName]);
    const afterFirst = fake.calls.filter((c) => c.kind === "write").length;
    assert.ok(afterFirst > 0, "expected skill files to be written");
    await manager.ensureSkills("chat-1", [skillName]);
    assert.equal(
      fake.calls.filter((c) => c.kind === "write").length,
      afterFirst
    );
  });
});

test("a released sandbox is recreated and re-provisioned", async () => {
  const fake = makeFakeProvider();
  const manager = new SandboxManager(fake.provider);
  await withWorkspaceRoot(async () => {
    const skillName = "data-analysis";
    await manager.ensureSkills("chat-1", [skillName]);
    const firstCount = fake.calls.filter((c) => c.kind === "write").length;
    await manager.releaseSandbox("chat-1");
    await manager.ensureSkills("chat-1", [skillName]);
    assert.equal(fake.created, 2);
    assert.ok(
      fake.calls.filter((c) => c.kind === "write").length > firstCount,
      "expected a fresh sandbox to receive the skill files again"
    );
  });
});

test("a stale sandbox is evicted and the command retried once", async () => {
  const fake = makeFakeProvider({ failFirstRun: true });
  const manager = new SandboxManager(fake.provider);
  await withWorkspaceRoot(async () => {
    const result = await manager.runCommand("chat-1", "echo retry");
    assert.equal(result.exitCode, 0);
    assert.equal(fake.created, 2);
    assert.ok(fake.calls.some((c) => c.kind === "kill"));
  });
});

test("runCommand forwards a command timeout", async () => {
  const fake = makeFakeProvider();
  const manager = new SandboxManager(fake.provider);
  const seen: Array<number | undefined> = [];
  const original = fake.provider.createSandbox.bind(fake.provider);
  fake.provider.createSandbox = async (chatId: string) => {
    const inst = await original(chatId);
    const run = inst.runCommand.bind(inst);
    inst.runCommand = async (command, opts) => {
      seen.push(opts?.timeoutMs);
      return run(command, opts);
    };
    return inst;
  };
  await withWorkspaceRoot(async () => {
    await manager.runCommand("chat-1", "true");
    const explicit = seen.filter((v) => typeof v === "number");
    assert.ok(explicit.length > 0, "expected a timeout to be forwarded");
    assert.ok((explicit.at(-1) ?? 0) > 0);
  });
});

test("installFromCommand installs only non-stdlib imports", async () => {
  const fake = makeFakeProvider();
  const manager = new SandboxManager(fake.provider);
  await withWorkspaceRoot(async (root) => {
    // No workspace files; the install should still be attempted via pip.
    await manager.runCommand("chat-1", 'python -c "import pandas"', {
      installFromCommand: true,
    });
    const runs = fake.calls.filter((c) => c.kind === "run").map((c) => c.value);
    assert.ok(
      runs.some((c) => c.includes("pip install") && c.includes("pandas")),
      `expected a pip install of pandas, got: ${runs.join(" | ")}`
    );
    assert.ok(runs.includes('python -c "import pandas"'));

    // Re-running must not install pandas again.
    await manager.runCommand("chat-1", 'python -c "import pandas"', {
      installFromCommand: true,
    });
    const installs = fake.calls.filter(
      (c) => c.kind === "run" && c.value.includes("pip install")
    ).length;
    assert.equal(installs, 1);
    void root;
  });
});

test("local workspace files are pushed to the sandbox", async () => {
  const fake = makeFakeProvider();
  const manager = new SandboxManager(fake.provider);
  await withWorkspaceRoot(async (root) => {
    const chatDir = path.join(root, "chat-1");
    await mkdir(chatDir, { recursive: true });
    await writeFile(path.join(chatDir, "data.csv"), "a,b\n1,2\n");
    await manager.runCommand("chat-1", "ls");
    const writes = fake.calls
      .filter((c) => c.kind === "write")
      .map((c) => c.value);
    assert.ok(writes.includes("/workspace/data.csv"), writes.join(","));
  });
});

test("the bootstrap command is valid shell", async () => {
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const run = promisify(execFile);

  const fake = makeFakeProvider();
  const manager = new SandboxManager(fake.provider);
  await withWorkspaceRoot(async () => {
    await manager.getSandbox("chat-1");
  });

  const bootstrap = fake.calls.find(
    (c) => c.kind === "run" && isBootstrap(c.value)
  );
  assert.ok(bootstrap, "expected a bootstrap command to run");
  // `bash -n` parses without executing; a malformed `|| &&` chain fails here.
  await run("bash", ["-n", "-c", bootstrap.value]);
});

test("a stale retry re-provisions skills onto the fresh sandbox", async () => {
  const fake = makeFakeProvider({ failFirstRun: true });
  const manager = new SandboxManager(fake.provider);
  await withWorkspaceRoot(async () => {
    // Provision a skill on sandbox #1, then have the next command hit a stale
    // error so the manager evicts and retries on sandbox #2.
    await manager.ensureSkills("chat-1", ["data-analysis"]);
    assert.ok(
      (fake.instanceWrites.get("sbx-1") ?? []).some((p) =>
        p.startsWith("/skills/data-analysis/")
      ),
      "sandbox #1 should have received the skill files"
    );

    await manager.runCommand("chat-1", "echo retry");

    const second = fake.instanceWrites.get("sbx-2") ?? [];
    assert.ok(
      second.some((p) => p.includes("/skills/data-analysis/SKILL.md")),
      `fresh sandbox should receive the skill again, got: ${second.join(", ")}`
    );
  });
});
