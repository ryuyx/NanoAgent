import { streamText } from "ai";
import { updateDocumentPrompt } from "@/lib/ai/prompts";
import { getLanguageModel } from "@/lib/ai/providers";
import { createDocumentHandler } from "@/lib/artifacts/server";

const createSheetPrompt = (userContext?: string) => {
  let prompt = `You are a spreadsheet creation assistant. Create spreadsheets in CSV format based on user requirements.

Requirements:
- Use clear, descriptive column headers
- Include realistic, meaningful sample data
- Format numbers and dates consistently
- Keep the data well-structured and meaningful
- Output ONLY valid CSV format (comma-separated values)
- First row must be column headers
- Use double quotes for values containing commas`;

  if (userContext?.includes("=== 用户上传的附件 ===")) {
    prompt += `\n\nCRITICAL - Data from Attachments Available:
The user has uploaded data files (Excel/CSV). You MUST:
1. Use the actual data from the attachments provided below
2. Transform, reorganize, or summarize the attachment data as requested
3. Do not invent new data - work with the real data provided
4. Maintain data accuracy and integrity
5. If the user asks for analysis, create summary tables based on the attachment data`;
  } else {
    prompt += `\n\nNo attachments provided. Create realistic sample data that matches the user's request.`;
  }

  prompt +=
    "\n\nOutput ONLY the raw CSV data. No explanations, no markdown fences.";

  return prompt;
};

export const sheetDocumentHandler = createDocumentHandler<"sheet">({
  kind: "sheet",
  onCreateDocument: async ({ title, dataStream, modelId, userContext }) => {
    let draftContent = "";

    const { fullStream } = streamText({
      model: getLanguageModel(modelId),
      system: createSheetPrompt(userContext),
      prompt: `Create a spreadsheet for: ${title}\n\n${userContext || ""}`,
    });

    for await (const delta of fullStream) {
      if (delta.type === "text-delta") {
        draftContent += delta.text;
        dataStream.write({
          type: "data-sheetDelta",
          data: draftContent,
          transient: true,
        });
      }
    }

    return draftContent;
  },
  onUpdateDocument: async ({ document, description, dataStream, modelId }) => {
    let draftContent = "";

    const { fullStream } = streamText({
      model: getLanguageModel(modelId),
      system: `${updateDocumentPrompt(document.content, "sheet")}\n\nOutput ONLY the raw CSV data. No explanations, no markdown fences.`,
      prompt: description,
    });

    for await (const delta of fullStream) {
      if (delta.type === "text-delta") {
        draftContent += delta.text;
        dataStream.write({
          type: "data-sheetDelta",
          data: draftContent,
          transient: true,
        });
      }
    }

    return draftContent;
  },
});
