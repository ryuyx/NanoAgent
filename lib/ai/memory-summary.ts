import { generateText } from "ai";
import { getLanguageModel } from "./providers";

const SUMMARY_MODEL = "gpt-4o-mini";

// The summary model accepts ~128k tokens, and conversations that trip the
// token-budget prune can produce a dropped-history text far larger than that.
// Cap the input at ~100k chars: even for CJK text (~1 token/char) this stays
// under the limit, where the /3 heuristic used elsewhere would underestimate.
const MAX_SUMMARY_INPUT_CHARS = 100_000;

export type ConversationSummary = {
  summary: string;
  userPreferences: string[];
  keyFacts: string[];
};

const SUMMARY_PROMPT = `Summarize the preceding conversation concisely in Chinese. Extract:

1. **summary**: A 2-3 sentence overview of what was discussed.
2. **userPreferences**: Any explicit preferences, requirements, or constraints stated by the user.
3. **keyFacts**: Facts, decisions, or data points established in the conversation.

Output as valid JSON with keys: summary, userPreferences (array), keyFacts (array).`;

export async function generateConversationSummary(
  messages: string
): Promise<ConversationSummary> {
  // Keep the tail: the most recent dropped content is closest to the context
  // that remains, so it matters most for continuity.
  const truncated =
    messages.length > MAX_SUMMARY_INPUT_CHARS
      ? `${messages.slice(-MAX_SUMMARY_INPUT_CHARS)}\n…(更早内容已省略)`
      : messages;

  try {
    const result = await generateText({
      model: getLanguageModel(SUMMARY_MODEL),
      messages: [
        { role: "system", content: SUMMARY_PROMPT },
        { role: "user", content: `Conversation to summarize:\n\n${truncated}` },
      ],
    });

    const text = result.text.trim();
    const jsonStart = text.indexOf("{");
    const jsonEnd = text.lastIndexOf("}");
    if (jsonStart !== -1 && jsonEnd !== -1) {
      return JSON.parse(
        text.slice(jsonStart, jsonEnd + 1)
      ) as ConversationSummary;
    }

    return { summary: text, userPreferences: [], keyFacts: [] };
  } catch {
    return { summary: "", userPreferences: [], keyFacts: [] };
  }
}

export function formatSummaryContext(
  summary: ConversationSummary | null
): string {
  if (!summary?.summary) {
    return "";
  }

  const parts: string[] = [`[对话历史摘要] ${summary.summary}`];

  if (summary.userPreferences.length > 0) {
    parts.push(`[用户偏好] ${summary.userPreferences.join("；")}`);
  }

  if (summary.keyFacts.length > 0) {
    parts.push(`[已确认信息] ${summary.keyFacts.join("；")}`);
  }

  return `\n\n---\n以下为本对话之前讨论过的内容摘要，供参考：\n${parts.join("\n")}`;
}
