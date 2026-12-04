import { tool } from "ai";
import { z } from "zod";
import { sandboxManager } from "@/lib/sandbox";
import { defineTool } from "./tool-definitions";
import { limitToolOutput } from "./output-limit";

export const runShell = defineTool(
  "runShell",
  `**Using runShell:**
- Use this tool to run shell commands inside the sandbox workspace
- Common data-analysis packages (pandas, numpy, matplotlib, openpyxl) are installed on demand; if an import fails with ModuleNotFoundError, install it first with \`pip install <package>\` (or \`npm install <package>\` for Node)
- FORBIDDEN: curl, apt-get, apt, yum, dnf, brew, snap, cargo, yarn and any other system/language package managers — use pip or npm ONLY
- Only use safe, read-oriented commands or package management: pip install, ls, cat, head, tail, grep, find, wc, diff, sort, awk, echo, pwd, mkdir
`,
  ({ chatId, activeSkills }) =>
    tool({
      description:
        "Execute a shell command inside the sandbox workspace and return stdout/stderr. " +
        "Common data-analysis packages are installed on demand; if an import fails with ModuleNotFoundError, run `pip install <package>` (or \`npm install <package>\` for Node) first. " +
        "FORBIDDEN commands: curl, apt-get, apt, yum, dnf, brew, snap, cargo, yarn, or any system package manager — pip/npm only. " +
        "Only use safe commands: pip install, npm install, file inspection (ls/cat/head/tail/grep/find/wc/diff), text processing (sort/awk/sed), echo, pwd, mkdir.",
      inputSchema: z.object({
        description: z
          .string()
          .optional()
          .describe(
            "简短描述当前命令执行的目的，例如：'查看文件'、'安装依赖'、'检查环境'。请用中文，控制在 10 字以内。"
          ),
        command: z
          .string()
          .describe(
            "Shell command to run, e.g. `ls /workspace`, `python -c \"import pandas as pd; print(pd.__version__)\"`, `cat /workspace/result.csv`."
          ),
      }),
      execute: async ({ command }) => {
        const effectiveChatId = chatId ?? "default";
        try {
          await sandboxManager.ensureSkills(effectiveChatId, activeSkills);
          const result = await sandboxManager.runCommand(
            effectiveChatId,
            command,
            { installFromCommand: true }
          );

          const output = (result.stdout ?? "").trim();
          const errors = (result.stderr ?? "").trim();
          const limitedOutput = limitToolOutput(output);
          const limitedError = limitToolOutput(errors);
          const exitCode = result.exitCode ?? 0;

          const response: Record<string, unknown> = {
            success: exitCode === 0,
            command,
            output: limitedOutput.text,
            outputTruncated: limitedOutput.truncated,
            outputOriginalLength: limitedOutput.originalLength,
            error:
              limitedError.text ||
              (exitCode !== 0 ? `Process exited with code ${exitCode}` : undefined),
            errorTruncated: limitedError.truncated,
            errorOriginalLength: limitedError.originalLength,
          };

          return response;
        } catch (err) {
          return {
            success: false,
            command,
            output: "",
            error: err instanceof Error ? err.message : String(err),
          };
        }
      },
    })
);
