import { tool } from "ai";
import { z } from "zod";
import { sandboxManager } from "@/lib/sandbox";
import { defineTool } from "./tool-definitions";

function isDocumentationPath(filePath: string): boolean {
  return /\.md$/i.test(filePath);
}

export const write = defineTool(
  "write",
  `**Using write:**
- Use this tool to write text content to a file in the sandbox workspace
- This tool OVERWRITES existing file content at the target path
- If the target file already exists, you MUST call \`read\` on the same path first
- Writing markdown/docs (\`.md\`, \`README.md\`) is blocked by default. Only allow it when explicitly requested by the user
- Always prefer editing existing project files over creating new files
- When writing an HTML report, reference workspace images, CSS, JavaScript, and other local assets relative to the HTML file, e.g. \`<img src="./chart.png">\` or \`<img src="assets/chart.png">\`
- NEVER use \`/chart.png\`, \`/workspace/chart.png\`, or \`file:///workspace/chart.png\` for local assets in HTML because those URLs do not resolve in the online preview
- Creating new files is enabled by default (createIfMissing defaults to true).
`,
  ({ chatId }) =>
    tool({
      description:
        "Write text content to a file inside the sandbox workspace. " +
        "Overwrites existing files. Best practice: read existing files first via read before writing. " +
        "Creating new files is enabled by default; writing markdown docs (*.md) is blocked unless explicitly enabled. " +
        "In HTML reports, local workspace assets must use paths relative to the HTML file, such as `./chart.png`; never use root-relative or `file:///workspace` asset URLs.",
      inputSchema: z.object({
        filePath: z
          .string()
          .describe(
            "Absolute path inside the sandbox workspace, e.g. `/workspace/output.txt`."
          ),
        content: z.string().describe("Full file content to write."),
        createIfMissing: z
          .boolean()
          .optional()
          .default(true)
          .describe(
            "Allow creating a new file when target path does not exist. Default: true."
          ),
        allowDocumentationWrite: z
          .boolean()
          .optional()
          .default(false)
          .describe(
            "Allow writing markdown docs (*.md/README.md). Only set true when user explicitly requests it."
          ),
      }),
      execute: async ({
        filePath,
        content,
        createIfMissing = true,
        allowDocumentationWrite = false,
      }) => {
        const effectiveChatId = chatId ?? "default";

        try {
          if (!filePath.startsWith("/workspace/")) {
            return {
              success: false,
              error:
                "Invalid path. Only absolute paths under /workspace/ are allowed.",
            };
          }

          if (isDocumentationPath(filePath) && !allowDocumentationWrite) {
            return {
              success: false,
              error:
                "Writing markdown/docs is blocked by default. Set allowDocumentationWrite=true only when explicitly requested by the user.",
            };
          }

          const statResult = await sandboxManager.runCommand(
            effectiveChatId,
            `stat -c '%F' ${JSON.stringify(filePath)} 2>&1`
          );

          const exists = statResult.exitCode === 0;

          if (exists) {
            const fileType = statResult.stdout.trim();
            if (fileType === "directory") {
              return {
                success: false,
                error: `Target path is a directory, not a file: ${filePath}`,
              };
            }
          } else if (!createIfMissing) {
            return {
              success: false,
              error:
                "Target file does not exist. Creating new files is blocked unless createIfMissing=true.",
            };
          }

          const writeScript = [
            "python - <<'PY'",
            "from pathlib import Path",
            `target = Path(${JSON.stringify(filePath)})`,
            `content = ${JSON.stringify(content)}`,
            "target.parent.mkdir(parents=True, exist_ok=True)",
            "target.write_text(content, encoding='utf-8')",
            "PY",
          ].join("\n");

          const writeResult = await sandboxManager.runCommand(
            effectiveChatId,
            writeScript
          );

          if (writeResult.exitCode !== 0) {
            return {
              success: false,
              error: writeResult.stderr || writeResult.stdout || "Failed to write file.",
            };
          }

          return {
            success: true,
            filePath,
            bytesWritten: Buffer.byteLength(content, "utf-8"),
            overwritten: exists,
            created: !exists,
          };
        } catch (err) {
          return {
            success: false,
            error: err instanceof Error ? err.message : String(err),
          };
        }
      },
    })
);
