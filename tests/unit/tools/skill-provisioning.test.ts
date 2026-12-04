import assert from "node:assert/strict";
import { test } from "node:test";
import { executePython } from "../../../lib/ai/tools/execute-python";
import { read } from "../../../lib/ai/tools/read";
import { runShell } from "../../../lib/ai/tools/run-shell";
import type { ToolFactoryProps } from "../../../lib/ai/tools/tool-definitions";
import { sandboxManager } from "../../../lib/sandbox";

type Call = [chatId: string, names: string[] | undefined];

function props(overrides: Partial<ToolFactoryProps> = {}): ToolFactoryProps {
  return {
    chatId: "chat-1",
    activeSkills: ["data-analysis"],
    modelId: "test-model",
    ...overrides,
  } as unknown as ToolFactoryProps;
}

async function callExecute(
  registration: { factory: (p: ToolFactoryProps) => unknown },
  input: unknown
): Promise<void> {
  const built = registration.factory(props()) as {
    execute: (input: unknown, opts: unknown) => Promise<unknown>;
  };
  await built.execute(input, {
    toolCallId: "call-1",
    messages: [],
  });
}

function patchManager(overrides: {
  ensureSkills: (chatId: string, names: string[] | undefined) => Promise<void>;
  runCommand?: (chatId: string, command: string) => Promise<unknown>;
  runPython?: (chatId: string, code: string) => Promise<unknown>;
}) {
  const original = {
    ensureSkills: sandboxManager.ensureSkills,
    runCommand: sandboxManager.runCommand,
    runPython: sandboxManager.runPython,
  };
  sandboxManager.ensureSkills = overrides.ensureSkills;
  if (overrides.runCommand) {
    sandboxManager.runCommand = overrides.runCommand as never;
  }
  if (overrides.runPython) {
    sandboxManager.runPython = overrides.runPython as never;
  }
  return () => {
    sandboxManager.ensureSkills = original.ensureSkills;
    sandboxManager.runCommand = original.runCommand;
    sandboxManager.runPython = original.runPython;
  };
}

const okResult = { stdout: "", stderr: "", exitCode: 0 };

test("runShell provisions active skills before running the command", async () => {
  const skills: Call[] = [];
  const order: string[] = [];
  const restore = patchManager({
    ensureSkills: async (chatId, names) => {
      skills.push([chatId, names]);
      order.push("skills");
    },
    runCommand: async () => {
      order.push("command");
      return okResult;
    },
  });
  try {
    await callExecute(runShell, { command: "ls" });
  } finally {
    restore();
  }
  assert.deepEqual(skills, [["chat-1", ["data-analysis"]]]);
  assert.deepEqual(order, ["skills", "command"]);
});

test("executePython provisions active skills before running", async () => {
  const skills: Call[] = [];
  const restore = patchManager({
    ensureSkills: async (chatId, names) => {
      skills.push([chatId, names]);
    },
    runPython: async () => ({ stdout: "", stderr: "boom", exitCode: 1 }),
  });
  try {
    await callExecute(executePython, { code: "print(1)" });
  } finally {
    restore();
  }
  assert.deepEqual(skills, [["chat-1", ["data-analysis"]]]);
});

test("read provisions active skills before inspecting a path", async () => {
  const skills: Call[] = [];
  const restore = patchManager({
    ensureSkills: async (chatId, names) => {
      skills.push([chatId, names]);
    },
    runCommand: async () => ({
      stdout: "No such file",
      stderr: "",
      exitCode: 1,
    }),
  });
  try {
    await callExecute(read, { filePath: "/skills/data-analysis/SKILL.md" });
  } finally {
    restore();
  }
  assert.deepEqual(skills, [["chat-1", ["data-analysis"]]]);
});

test("runShell requests on-demand package installation", async () => {
  const seen: Array<{ chatId: string; options: unknown }> = [];
  const restore = patchManager({
    ensureSkills: async () => undefined,
  });
  sandboxManager.runCommand = (async (
    chatId: string,
    _command: string,
    options?: unknown
  ) => {
    seen.push({ chatId, options });
    return okResult;
  }) as never;
  try {
    await callExecute(runShell, { command: 'python -c "import pandas"' });
  } finally {
    restore();
  }
  assert.deepEqual(seen[0]?.options, { installFromCommand: true });
});

test("tools are no-ops when no skills are active", async () => {
  const skills: Call[] = [];
  const restore = patchManager({
    ensureSkills: async (chatId, names) => {
      skills.push([chatId, names]);
    },
    runCommand: async () => okResult,
  });
  try {
    const built = runShell.factory(
      props({ activeSkills: undefined })
    ) as unknown as {
      execute: (i: unknown, o: unknown) => Promise<unknown>;
    };
    await built.execute({ command: "ls" }, { toolCallId: "c", messages: [] });
  } finally {
    restore();
  }
  assert.deepEqual(skills, [["chat-1", undefined]]);
});
