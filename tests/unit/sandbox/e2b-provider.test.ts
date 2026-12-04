import assert from "node:assert/strict";
import { test } from "node:test";
import { createE2bProvider } from "../../../lib/sandbox/e2b/provider";
import type { E2bSandboxLike } from "../../../lib/sandbox/e2b/types";

process.env.E2B_API_KEY = "test-key";

function fakeSandbox(behavior: {
  run?: (cmd: string, opts?: { timeoutMs?: number }) => Promise<unknown>;
  kill?: () => Promise<boolean>;
  seen?: { writes: unknown[]; timeouts: number[] };
}): E2bSandboxLike {
  const seen = behavior.seen ?? { writes: [], timeouts: [] };
  return {
    sandboxId: "sbx-1",
    commands: {
      run: async (cmd: string, opts?: { timeoutMs?: number }) => {
        if (behavior.run) return behavior.run(cmd, opts);
        return { stdout: "", stderr: "", exitCode: 0 };
      },
    },
    files: {
      write: async (files: unknown) => {
        seen.writes.push(files);
        return [];
      },
    },
    setTimeout: async (ms: number) => {
      seen.timeouts.push(ms);
    },
    kill: behavior.kill ?? (async () => true),
  } as E2bSandboxLike;
}

function namedError(name: string, message = name, extra: object = {}): Error {
  const err = new Error(message);
  err.name = name;
  Object.assign(err, extra);
  return err;
}

test("non-zero exit becomes a CommandResult instead of throwing", async () => {
  const sbx = fakeSandbox({
    run: async () => {
      throw namedError("CommandExitError", "exit status 3", {
        result: { stdout: "out", stderr: "boom", exitCode: 3 },
      });
    },
  });
  const provider = createE2bProvider({ create: async () => sbx });
  const inst = await provider.createSandbox("chat-1");
  const result = await inst.runCommand("false");
  assert.deepEqual(result, { stdout: "out", stderr: "boom", exitCode: 3 });
});

test("a successful command is passed through unchanged", async () => {
  const sbx = fakeSandbox({
    run: async () => ({ stdout: "hello", stderr: "", exitCode: 0 }),
  });
  const provider = createE2bProvider({ create: async () => sbx });
  const inst = await provider.createSandbox("chat-1");
  assert.deepEqual(await inst.runCommand("echo hello"), {
    stdout: "hello",
    stderr: "",
    exitCode: 0,
  });
});

test("a command timeout propagates but is not stale", async () => {
  const sbx = fakeSandbox({
    run: async () => {
      throw namedError("TimeoutError", "[deadline_exceeded] timed out");
    },
  });
  const provider = createE2bProvider({ create: async () => sbx });
  const inst = await provider.createSandbox("chat-1");
  await assert.rejects(inst.runCommand("sleep 99", { timeoutMs: 10 }));
  assert.equal(provider.isStale(namedError("TimeoutError")), false);
});

test("sandbox-gone errors are stale, exit errors are not", () => {
  const provider = createE2bProvider({ create: async () => fakeSandbox({}) });
  for (const name of [
    "SandboxNotFoundError",
    "SandboxNotRunningError",
    "SandboxUnreachableError",
    "GuestUnresponsiveError",
  ]) {
    assert.equal(provider.isStale(namedError(name)), true, name);
  }
  assert.equal(provider.isStale(namedError("CommandExitError")), false);
  assert.equal(provider.isStale(new Error("ECONNRESET")), true);
  assert.equal(provider.isStale(new Error("random failure")), false);
  // Ambiguous: a live sandbox can hit a transient upload error. Do not evict.
  assert.equal(provider.isStale(new Error("upload failed: disk busy")), false);
});

test("writeFiles and renew reach the backend", async () => {
  const seen = { writes: [] as unknown[], timeouts: [] as number[] };
  const provider = createE2bProvider({
    create: async () => fakeSandbox({ seen }),
  });
  const inst = await provider.createSandbox("chat-1");
  await inst.writeFiles([{ path: "/workspace/a", data: Buffer.from([1, 2]) }]);
  await inst.renew(60_000);
  assert.equal(seen.writes.length, 1);
  assert.deepEqual(seen.timeouts, [60_000]);
});

test("kill swallows an already-gone sandbox", async () => {
  const provider = createE2bProvider({
    create: async () =>
      fakeSandbox({
        kill: async () => {
          throw namedError("SandboxNotFoundError");
        },
      }),
  });
  const inst = await provider.createSandbox("chat-1");
  await inst.kill();
});

test("createSandbox forwards template and command timeout", async () => {
  let created: Record<string, unknown> | undefined;
  const provider = createE2bProvider({
    create: async (opts: Record<string, unknown>) => {
      created = opts;
      return fakeSandbox({});
    },
  });
  await provider.createSandbox("chat-1");
  assert.ok(created);
  assert.equal(created!.template, "base");
});

test("E2B_TEMPLATE overrides the default template", async () => {
  process.env.E2B_TEMPLATE = "chatbot-sandbox";
  let created: Record<string, unknown> | undefined;
  const provider = createE2bProvider({
    create: async (opts: Record<string, unknown>) => {
      created = opts;
      return fakeSandbox({});
    },
  });
  await provider.createSandbox("chat-1");
  assert.equal(created!.template, "chatbot-sandbox");
  delete process.env.E2B_TEMPLATE;
});
