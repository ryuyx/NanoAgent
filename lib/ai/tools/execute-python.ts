import { tool } from "ai";
import path from "node:path";
import { z } from "zod";
import { sandboxManager } from "@/lib/sandbox";
import {
  listWorkspaceFiles,
  writeWorkspaceFile,
} from "@/lib/storage/workspace";
import { defineTool } from "./tool-definitions";
import { limitToolOutput } from "./output-limit";

const IMAGE_LINE_PATTERN = /^data:image\/[a-zA-Z0-9.+-]+;base64,/;
const MAX_SYNCED_IMAGES = 8;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".svg",
]);

function extensionFromMime(mime: string): string {
  switch (mime.toLowerCase()) {
    case "image/jpeg":
      return "jpg";
    case "image/svg+xml":
      return "svg";
    default:
      return mime.split("/")[1] ?? "png";
  }
}

async function persistDataUrlImages(options: {
  chatId: string;
  stdout: string;
}): Promise<{ textOutput: string; imageUrls: string[] }> {
  const lines = options.stdout.split("\n");
  const imageUrls: string[] = [];
  const textLines: string[] = [];

  let imageIndex = 1;
  for (const line of lines) {
    if (!IMAGE_LINE_PATTERN.test(line)) {
      textLines.push(line);
      continue;
    }

    if (imageUrls.length >= MAX_SYNCED_IMAGES) {
      continue;
    }

    const separatorIndex = line.indexOf(",");
    if (separatorIndex < 0) {
      continue;
    }

    const header = line.slice(0, separatorIndex);
    const payload = line.slice(separatorIndex + 1);
    const mimeMatch = header.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64$/);
    if (!mimeMatch) {
      continue;
    }

    let buffer: Buffer;
    try {
      buffer = Buffer.from(payload, "base64");
    } catch {
      continue;
    }

    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
      continue;
    }

    const extension = extensionFromMime(mimeMatch[1]);
    const filename = `sandbox-output-${Date.now()}-${imageIndex}.${extension}`;
    await writeWorkspaceFile(options.chatId, filename, buffer, mimeMatch[1]);
    imageUrls.push(`/${filename}`);
    imageIndex += 1;
  }

  return {
    textOutput: textLines.join("\n").trim(),
    imageUrls,
  };
}

/**
 * Scan the local workspace directory for image files written after sinceEpochMs.
 * `syncWorkspaceBack` in SandboxManager has already copied sandbox files locally,
 * so we just need to find them here without another sandbox round-trip.
 */
async function syncGeneratedWorkspaceImages(options: {
  chatId: string;
  sinceEpochMs: number;
}): Promise<string[]> {
  // Allow a 3-second buffer to account for filesystem write delays
  const sinceMs = options.sinceEpochMs - 3000;
  const files = await listWorkspaceFiles(options.chatId);
  return files
    .filter((file) => {
      const ext = path.extname(file.path).toLowerCase();
      return (
        IMAGE_EXTENSIONS.has(ext) &&
        file.size > 0 &&
        file.size <= MAX_IMAGE_BYTES &&
        (file.lastModified?.getTime() ?? 0) >= sinceMs
      );
    })
    .sort(
      (a, b) =>
        (a.lastModified?.getTime() ?? 0) - (b.lastModified?.getTime() ?? 0)
    )
    .slice(0, MAX_SYNCED_IMAGES)
    .map((file) => `/${file.path}`);
}

export const executePython = defineTool(
  "executePython",
  `**Using executePython:**
- Use this tool to silently run Python in the background when you need exact computed values (statistics, aggregations, calculations, file inspection) before answering
- Prefer executePython over guessing; run code first, then answer based on the real output
- Do NOT use executePython for creating visible code artifacts — use the artifact system for that
- CRITICAL: After execution, the output is already displayed in the tool result panel. NEVER copy-paste or re-print the raw output in your text reply — only summarize key findings in natural language. If the output contains ASCII art, tables, or special characters, do NOT include them in your response.

**Displaying generated images:**
- If the tool result contains a non-empty \`imageUrls\` array, the sandbox saved image files (e.g. matplotlib plots) to the workspace
- You MUST embed every image in your reply using Markdown image syntax: \`![图片描述](url)\`
- Use the exact URL from \`imageUrls\`, e.g. \`![销售趋势图](/chart.png)\`
- Place image tags naturally after any explanatory text
- To personally inspect an image's visual content (e.g. self-check whether a chart looks correct, answer "图里画的是什么"), call the \`read\` tool with the image path — the image will be provided to you visually in the next step (vision-capable models only)

**Generating HTML reports:**
- When an HTML report references images, CSS, JavaScript, or other files saved in the workspace, ALWAYS use paths relative to the HTML file, e.g. \`<img src="./chart.png">\` or \`<img src="assets/chart.png">\`
- NEVER use root-relative paths such as \`/chart.png\` or \`/workspace/chart.png\`, and NEVER use sandbox filesystem URLs such as \`file:///workspace/chart.png\`; they will not resolve in the online report preview
- Save related assets next to the HTML file or in a relative subdirectory so the report remains portable

**Handling network requests:**
- When using \`requests\`, \`urllib\`, or any HTTP client to download external resources, ALWAYS pass \`timeout=60\` to prevent hanging indefinitely
- Example: \`requests.get(url, timeout=60)\` or \`urllib.request.urlopen(url, timeout=60)\`
- This applies to ALL outbound HTTP requests — downloading files, calling APIs, fetching data, etc.

**Handling uploaded data files (Excel/CSV):**
- When the user's message contains a [File: ...] block, they have uploaded a data file
- Use executePython tool to read and analyze the complete file data
- Uploaded files are automatically mounted at /workspace/<filename> inside the sandbox
- Reference files by their filename only, e.g. open("/workspace/data.xlsx") or pd.read_csv("/workspace/data.csv")
- For Excel/CSV files: read the complete file, not just a preview, to provide accurate analysis`,
  ({ chatId, activeSkills }) =>
    tool({
      description:
        "Execute Python code in the chat workspace and return the output. Use this to run calculations, analyze data, read uploaded files, generate statistics, or verify results. Prefer this over guessing when exact values are needed.",
      inputSchema: z.object({
        description: z
          .string()
          .optional()
          .describe(
            "简短描述当前代码执行的目的，例如：'数据分析'、'图表生成'、'统计计算'、'读取文件'。请用中文，控制在 10 字以内。"
          ),
        code: z
          .string()
          .describe(
            "Complete, self-contained Python code to execute. Use print() to output results. When using matplotlib, set plt.rcParams['font.sans-serif'] = ['WenQuanYi Micro Hei'] to support Chinese characters."
          ),
      }),
      execute: async ({ code }) => {
        try {
          const effectiveChatId = chatId ?? "default";
          const startedAt = Date.now();
          await sandboxManager.ensureSkills(effectiveChatId, activeSkills);
          const result = await sandboxManager.runPython(effectiveChatId, code);
          const output = (result.stdout ?? "").trim();
          const errors = (result.stderr ?? "").trim();
          const limitedError = limitToolOutput(errors);
          const exitCode = result.exitCode ?? 0;

          if (exitCode !== 0) {
            const limitedOutput = limitToolOutput(output);
            return {
              success: false,
              code,
              output: limitedOutput.text || "",
              outputTruncated: limitedOutput.truncated,
              outputOriginalLength: limitedOutput.originalLength,
              error: limitedError.text || `Process exited with code ${exitCode}`,
              errorTruncated: limitedError.truncated,
              errorOriginalLength: limitedError.originalLength,
            };
          }

          const { textOutput, imageUrls: dataUrlImageUrls } =
            await persistDataUrlImages({
            chatId: effectiveChatId,
            stdout: output,
          });

          const syncedImageUrls = await syncGeneratedWorkspaceImages({
            chatId: effectiveChatId,
            sinceEpochMs: startedAt,
          });

          const imageUrls = Array.from(
            new Set([...dataUrlImageUrls, ...syncedImageUrls])
          );
          const limitedTextOutput = limitToolOutput(textOutput);

          return {
            success: true,
            code,
            output: limitedTextOutput.text,
            outputTruncated: limitedTextOutput.truncated,
            outputOriginalLength: limitedTextOutput.originalLength,
            imageUrls,
            error: limitedError.text || undefined,
            errorTruncated: limitedError.truncated,
            errorOriginalLength: limitedError.originalLength,
          };
        } catch (err) {
          return {
            success: false,
            code,
            output: "",
            error: err instanceof Error ? err.message : String(err),
          };
        }
      },
    })
);
