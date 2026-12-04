import { tool } from "ai";
import { z } from "zod";
import { sandboxManager } from "@/lib/sandbox";
import { defineTool } from "./tool-definitions";

function normalizeLineEndings(text: string): string {
  return text.replaceAll("\r\n", "\n");
}

function detectLineEnding(text: string): "\n" | "\r\n" {
  return text.includes("\r\n") ? "\r\n" : "\n";
}

function convertToLineEnding(text: string, ending: "\n" | "\r\n"): string {
  if (ending === "\n") return text;
  return text.replaceAll("\n", "\r\n");
}

function countOccurrences(content: string, needle: string): number {
  if (needle.length === 0) return 0;

  let count = 0;
  let offset = 0;
  while (offset <= content.length) {
    const index = content.indexOf(needle, offset);
    if (index === -1) break;
    count += 1;
    offset = index + needle.length;
  }
  return count;
}

function applyEdit(
  content: string,
  oldString: string,
  newString: string,
  replaceAll: boolean
): { updated: string; replacements: number } {
  const exactCount = countOccurrences(content, oldString);

  if (exactCount > 0) {
    if (!replaceAll && exactCount > 1) {
      throw new Error(
        "Found multiple matches for oldString. Provide more surrounding lines in oldString to identify the correct match."
      );
    }

    return {
      updated: replaceAll
        ? content.replaceAll(oldString, newString)
        : content.replace(oldString, newString),
      replacements: replaceAll ? exactCount : 1,
    };
  }

  // Keep exact semantics while tolerating LF/CRLF differences.
  const ending = detectLineEnding(content);
  const normalizedContent = normalizeLineEndings(content);
  const normalizedOld = normalizeLineEndings(oldString);
  const normalizedNew = normalizeLineEndings(newString);
  const normalizedCount = countOccurrences(normalizedContent, normalizedOld);

  if (normalizedCount === 0) {
    throw new Error("oldString not found in content");
  }

  if (!replaceAll && normalizedCount > 1) {
    throw new Error(
      "Found multiple matches for oldString. Provide more surrounding lines in oldString to identify the correct match."
    );
  }

  const normalizedUpdated = replaceAll
    ? normalizedContent.replaceAll(normalizedOld, normalizedNew)
    : normalizedContent.replace(normalizedOld, normalizedNew);

  return {
    updated: convertToLineEnding(normalizedUpdated, ending),
    replacements: replaceAll ? normalizedCount : 1,
  };
}

export const edit = defineTool(
  "edit",
  `**Using edit:**
- Performs exact string replacements in existing files inside the sandbox workspace
- You MUST use read at least once before editing so you can copy exact indentation and spacing
- Preserve exact indentation from read output; do not include line-number prefixes (e.g. \`1: \`) in \`oldString\` or \`newString\`
- If \`oldString\` is not found, this tool returns: \`oldString not found in content\`
- If \`oldString\` matches multiple locations and \`replaceAll\` is false, this tool returns: \`Found multiple matches for oldString. Provide more surrounding lines in oldString to identify the correct match.\`
- Use \`replaceAll=true\` when you want to rename/replace all occurrences across the file
- Always prefer editing existing files. This tool does not create new files
`,
  ({ chatId }) =>
    tool({
      description:
        "Edit an existing file in the sandbox workspace by exact string replacement. " +
        "Supports single replacement or replace-all mode.",
      inputSchema: z.object({
        filePath: z
          .string()
          .describe(
            "Absolute path inside the sandbox workspace, e.g. `/workspace/main.py`."
          ),
        oldString: z
          .string()
          .min(1)
          .describe("Exact text to find in the file."),
        newString: z.string().describe("Replacement text."),
        replaceAll: z
          .boolean()
          .optional()
          .default(false)
          .describe(
            "When true, replace all matches. When false, requires exactly one match."
          ),
      }),
      execute: async ({ filePath, oldString, newString, replaceAll = false }) => {
        const effectiveChatId = chatId ?? "default";

        try {
          if (!filePath.startsWith("/workspace/")) {
            return {
              success: false,
              error:
                "Invalid path. Only absolute paths under /workspace/ are allowed.",
            };
          }

          const statResult = await sandboxManager.runCommand(
            effectiveChatId,
            `stat -c '%F' ${JSON.stringify(filePath)} 2>&1`
          );

          if (statResult.exitCode !== 0) {
            return {
              success: false,
              error: `Path not found: ${filePath}`,
            };
          }

          const fileType = statResult.stdout.trim();
          if (fileType === "directory") {
            return {
              success: false,
              error: `Target path is a directory, not a file: ${filePath}`,
            };
          }

          const readScript = [
            "python - <<'PY'",
            "from pathlib import Path",
            "import json",
            `target = Path(${JSON.stringify(filePath)})`,
            "content = target.read_text(encoding='utf-8')",
            "print(json.dumps({'success': True, 'content': content}))",
            "PY",
          ].join("\n");

          const readResult = await sandboxManager.runCommand(effectiveChatId, readScript);

          if (readResult.exitCode !== 0) {
            return {
              success: false,
              error: readResult.stderr || readResult.stdout || "Failed to read file.",
            };
          }

          const readLines = (readResult.stdout || "")
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean);
          const readPayloadLine = readLines[readLines.length - 1];

          if (!readPayloadLine) {
            return {
              success: false,
              error: "Failed to parse file content.",
            };
          }

          let readPayload: { success: boolean; content?: string; error?: string };
          try {
            readPayload = JSON.parse(readPayloadLine) as {
              success: boolean;
              content?: string;
              error?: string;
            };
          } catch {
            return {
              success: false,
              error: "Failed to parse file content.",
            };
          }

          if (!readPayload.success || typeof readPayload.content !== "string") {
            return {
              success: false,
              error: readPayload.error || "Failed to read file.",
            };
          }

          let updatedContent: string;
          let replacements = 0;
          try {
            const next = applyEdit(
              readPayload.content,
              oldString,
              newString,
              replaceAll
            );
            updatedContent = next.updated;
            replacements = next.replacements;
          } catch (editError) {
            return {
              success: false,
              error:
                editError instanceof Error
                  ? editError.message
                  : "Failed to edit file.",
            };
          }

          const writeScript = [
            "python - <<'PY'",
            "from pathlib import Path",
            `target = Path(${JSON.stringify(filePath)})`,
            `content = ${JSON.stringify(updatedContent)}`,
            "target.write_text(content, encoding='utf-8')",
            "PY",
          ].join("\n");

          const result = await sandboxManager.runCommand(effectiveChatId, writeScript);

          if (result.exitCode !== 0) {
            return {
              success: false,
              error: result.stderr || result.stdout || "Failed to edit file.",
            };
          }

          return {
            success: true,
            filePath,
            replacements,
            replaceAll,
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
