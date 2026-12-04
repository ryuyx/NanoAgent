import assert from "node:assert/strict";
import { test } from "node:test";
import { createOpensandboxProvider } from "../../../lib/sandbox/opensandbox/provider";

process.env.OPENSANDBOX_DOMAIN = "localhost:8080";

import type { OpensandboxSdkLike } from "../../../lib/sandbox/opensandbox/provider";

/**
 * Mirrors the real SDK: `SandboxException` / `SandboxApiException` put the
 * actionable code in `error.code`, while `name` is only the class name.
 */
function sdkError(
  className: string,
  code: string,
  message = code
): Error & { error: { code: string } } {
  const err = new Error(message) as Error & { error: { code: string } };
  err.name = className;
  err.error = { code };
  return err;
}

function makeSdk(behavior: {
  run?: (cmd: string, opts?: { timeoutSeconds?: number }) => Promise<unknown>;
  kill?: () => Promise<void>;
  close?: () => Promise<void>;
  calls?: string[];
  runOpts?: Array<{ timeoutSeconds?: number } | undefined>;
  runCommands?: string[];
}): OpensandboxSdkLike {
  const calls = behavior.calls ?? [];
  return {
    Sandbox: {
      create: async () => ({
        id: "osb-1",
        commands: {
          run: async (cmd: string, opts?: { timeoutSeconds?: number }) => {
            behavior.runOpts?.push(opts);
            behavior.runCommands?.push(cmd);
            if (behavior.run) {
              return (await behavior.run(cmd, opts)) as {
                exitCode: number | null;
                logs: {
                  stdout?: Array<{ text: string }>;
                  stderr?: Array<{ text: string }>;
                };
              };
            }
            return { exitCode: 0, logs: { stdout: [], stderr: [] } };
          },
        },
        files: {
          writeFiles: async () => undefined,
        },
        renew: async () => undefined,
        kill: async () => {
          calls.push("kill");
          if (behavior.kill) await behavior.kill();
        },
        close: async () => {
          calls.push("close");
          if (behavior.close) await behavior.close();
        },
      }),
    },
    ConnectionConfig: class {
      constructor(_opts: Record<string, unknown>) {}
    },
  };
}

test("stdout/stderr logs are joined into a CommandResult", async () => {
  const sdk = makeSdk({
    run: async () => ({
      exitCode: 2,
      logs: {
        stdout: [{ text: "line1" }, { text: "line2" }],
        stderr: [{ text: "err" }],
      },
    }),
  });
  const provider = createOpensandboxProvider(sdk);
  const inst = await provider.createSandbox("chat-1");
  const result = await inst.runCommand("anything");
  assert.deepEqual(result, {
    stdout: "line1\nline2",
    stderr: "err",
    exitCode: 2,
  });
});

test("kill both kills and closes the connection", async () => {
  const calls: string[] = [];
  const sdk = makeSdk({ calls });
  const provider = createOpensandboxProvider(sdk);
  const inst = await provider.createSandbox("chat-1");
  await inst.kill();
  assert.deepEqual(calls, ["kill", "close"]);
});

test("kill tolerates an already-expired sandbox", async () => {
  const sdk = makeSdk({
    kill: async () => {
      throw new Error("sandbox already expired");
    },
  });
  const provider = createOpensandboxProvider(sdk);
  const inst = await provider.createSandbox("chat-1");
  await inst.kill();
});

test("isStale reads the real SDK error shape (code nested in error.code)", () => {
  const sdk = makeSdk({});
  const provider = createOpensandboxProvider(sdk);

  // This is how the SDK actually throws, and it must be evicted.
  assert.equal(
    provider.isStale(sdkError("SandboxApiException", "UNEXPECTED_RESPONSE")),
    true
  );
  assert.equal(
    provider.isStale(sdkError("SandboxException", "CONNECTION_REFUSED")),
    true
  );
  assert.equal(
    provider.isStale(sdkError("SandboxException", "UNHEALTHY")),
    true
  );

  // Non-fatal codes/errors must NOT evict a healthy sandbox.
  assert.equal(
    provider.isStale(sdkError("SandboxException", "INVALID_ARGUMENT")),
    false
  );
  assert.equal(provider.isStale(new Error("some other failure")), false);
});

test("a wrapped error stays stale-classified (the path the manager uses)", async () => {
  const sdk = makeSdk({
    run: async () => {
      throw sdkError("SandboxApiException", "UNEXPECTED_RESPONSE");
    },
  });
  const provider = createOpensandboxProvider(sdk);
  const inst = await provider.createSandbox("chat-1");

  let caught: unknown;
  try {
    await inst.runCommand("anything");
  } catch (err) {
    caught = err;
  }
  assert.ok(caught instanceof Error);
  // The manager inspects the error the adapter threw, after wrapping.
  assert.equal(provider.isStale(caught), true);
});

test("a command timeout is forwarded to the SDK", async () => {
  const runOpts: Array<{ timeoutSeconds?: number } | undefined> = [];
  const sdk = makeSdk({ runOpts });
  const provider = createOpensandboxProvider(sdk);
  const inst = await provider.createSandbox("chat-1");
  await inst.runCommand("sleep 1", { timeoutMs: 1500 });
  assert.deepEqual(runOpts, [{ timeoutSeconds: 2 }]);
});

test("writeFiles creates parent directories before uploading", async () => {
  const runCommands: string[] = [];
  const sdk = makeSdk({ runCommands });
  const provider = createOpensandboxProvider(sdk);
  const inst = await provider.createSandbox("chat-1");
  await inst.writeFiles([
    { path: "/skills/data-analysis/scripts/a.py", data: "print(1)" },
    { path: "/skills/data-analysis/scripts/b.py", data: "print(2)" },
  ]);
  const mkdirs = runCommands.filter((c) => c.startsWith("mkdir -p"));
  assert.deepEqual(mkdirs, ['mkdir -p "/skills/data-analysis/scripts"']);
});
