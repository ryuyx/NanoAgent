import { streamText } from "ai";
import { updateDocumentPrompt } from "@/lib/ai/prompts";
import { getLanguageModel } from "@/lib/ai/providers";
import { createDocumentHandler } from "@/lib/artifacts/server";

function stripFences(code: string): string {
  return code
    .replace(/^```[\w]*\n?/, "")
    .replace(/\n?```\s*$/, "")
    .trim();
}

const createCodePrompt = (userContext?: string) => {
  let prompt = `You are a code generator that creates self-contained, executable Python or JavaScript code snippets.

Code Requirements:
1. Each snippet must be complete and runnable on its own
2. Use print/console.log to display outputs
3. Keep snippets concise and focused
4. Prefer standard library over external dependencies
5. Handle potential errors gracefully
6. Return meaningful output that demonstrates functionality
7. Don't use interactive input functions
8. Don't use infinite loops

Available Python packages:
- pandas
- openpyxl
- matplotlib`;

  if (userContext?.includes("=== 用户上传的附件 ===")) {
    prompt += `\n\nAttachment Data Available:
The user has provided file attachments with the following content. You can reference this data in your code if needed:
${userContext}

If the code needs to read the files directly:
- Files are accessible in the workspace directory by their filename
- For Excel: df = pd.read_excel("filename.xlsx", engine="openpyxl")
- For CSV: df = pd.read_csv("filename.csv")`;
  }

  prompt +=
    "\n\nOutput ONLY the code. No explanations, no markdown fences, no wrapping.";

  return prompt;
};

export const codeDocumentHandler = createDocumentHandler<"code">({
  kind: "code",
  onCreateDocument: async ({ title, dataStream, modelId, userContext }) => {
    let draftContent = "";

    const { fullStream } = streamText({
      model: getLanguageModel(modelId),
      system: createCodePrompt(userContext),
      prompt: `Create code for: ${title}\n\n${userContext || ""}`,
    });

    for await (const delta of fullStream) {
      if (delta.type === "text-delta") {
        draftContent += delta.text;
        dataStream.write({
          type: "data-codeDelta",
          data: stripFences(draftContent),
          transient: true,
        });
      }
    }

    return stripFences(draftContent);
  },
  onUpdateDocument: async ({ document, description, dataStream, modelId }) => {
    let draftContent = "";

    const { fullStream } = streamText({
      model: getLanguageModel(modelId),
      system: `${updateDocumentPrompt(document.content, "code")}\n\nOutput ONLY the complete updated code. No explanations, no markdown fences, no wrapping.`,
      prompt: description,
    });

    for await (const delta of fullStream) {
      if (delta.type === "text-delta") {
        draftContent += delta.text;
        dataStream.write({
          type: "data-codeDelta",
          data: stripFences(draftContent),
          transient: true,
        });
      }
    }

    return stripFences(draftContent);
  },
});
