import { smoothStream, streamText } from "ai";
import { updateDocumentPrompt } from "@/lib/ai/prompts";
import { getLanguageModel } from "@/lib/ai/providers";
import { createDocumentHandler } from "@/lib/artifacts/server";

const createTextPrompt = (title: string, userContext?: string) => {
  const hasAttachments = userContext?.includes("【文件:");

  let prompt = `You are a professional document writing assistant. Your task is to create a document STRICTLY based on the user's requirements and any provided attachments.

CRITICAL RULES:
1. NEVER generate generic, template-style content that doesn't directly relate to the user's specific request
2. If the user has uploaded attachments, you MUST use ONLY the information from those attachments to create the document
3. Do NOT invent facts, data, or examples - only use what is explicitly provided in the user's request or attachments
4. If the attachment content is insufficient to fulfill the request, state this clearly and ask for more information
5. The document title/topic is: "${title}"

Writing Guidelines:
1. Analyze the document title carefully and understand what type of document is needed (report, essay, analysis, summary, etc.)
2. Create content that is DIRECTLY RELEVANT to the title and user's request
3. Structure content logically with clear headings and sections
4. Use Markdown formatting appropriately
5. Ensure content is well-organized and professional`;

  if (hasAttachments) {
    prompt += `

ATTACHMENT HANDLING (CRITICAL):
The user has uploaded file attachments. You MUST:
1. Read and analyze ALL attachment content provided below
2. Extract ONLY the information that is RELEVANT to the document title: "${title}"
3. Use the attachment data to create the document - do NOT add unrelated generic content
4. If the attachment contains structured data (tables), summarize ONLY the relevant findings
5. If multiple attachments are provided, synthesize information from all relevant ones
6. Do NOT make up information that is not in the attachments unless explicitly stated in the document title`;
  } else {
    prompt += `

NO ATTACHMENTS:
Create a document based ONLY on the document title/topic provided. Do not add unnecessary generic examples or filler content.`;
  }

  prompt += `

Output the complete document in Markdown format with proper headings, lists, and formatting.`;

  return prompt;
};

export const textDocumentHandler = createDocumentHandler<"text">({
  kind: "text",
  onCreateDocument: async ({ title, dataStream, modelId, userContext }) => {
    let draftContent = "";

    const { fullStream } = streamText({
      model: getLanguageModel(modelId),
      system: createTextPrompt(title, userContext),
      experimental_transform: smoothStream({ chunking: "word" }),
      prompt: `Document Title/Topic: ${title}\n\n${userContext || "No additional context provided."}\n\nPlease create a comprehensive document based strictly on the above information. Only include content that is directly relevant to the title and provided context.`,
    });

    for await (const delta of fullStream) {
      if (delta.type === "text-delta") {
        draftContent += delta.text;
        dataStream.write({
          type: "data-textDelta",
          data: delta.text,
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
      system: updateDocumentPrompt(document.content, "text"),
      experimental_transform: smoothStream({ chunking: "word" }),
      prompt: description,
    });

    for await (const delta of fullStream) {
      if (delta.type === "text-delta") {
        draftContent += delta.text;
        dataStream.write({
          type: "data-textDelta",
          data: delta.text,
          transient: true,
        });
      }
    }

    return draftContent;
  },
});
