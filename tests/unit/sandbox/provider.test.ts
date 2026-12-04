import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type CommandResult,
  SANDBOX_PROVIDERS,
  type SandboxInstance,
} from "../../../lib/sandbox/provider";

test("provider ids are declared once", () => {
  assert.deepEqual([...SANDBOX_PROVIDERS], ["e2b", "opensandbox"]);
});

test("CommandResult shape", () => {
  const r: CommandResult = { stdout: "o", stderr: "e", exitCode: null };
  assert.equal(r.exitCode, null);
});

test("SandboxInstance minimal surface", async () => {
  const calls: string[] = [];
  const inst: SandboxInstance = {
    id: "x",
    runCommand: async () => ({ stdout: "", stderr: "", exitCode: 0 }),
    writeFiles: async (files) => {
      calls.push(...files.map((f) => f.path));
    },
    renew: async () => {},
    kill: async () => {
      calls.push("kill");
    },
  };
  await inst.writeFiles([{ path: "/workspace/a", data: Buffer.from([0, 1]) }]);
  await inst.kill();
  assert.deepEqual(calls, ["/workspace/a", "kill"]);
});
