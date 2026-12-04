import { countTokens } from "gpt-tokenizer";

export type SlidingWindowConfig = {
  maxTokens: number;
  reservedSystemTokens: number;
  keepRecentMessages: number;
};

export const DEFAULT_WINDOW_CONFIG: SlidingWindowConfig = {
  maxTokens: 512_000,
  reservedSystemTokens: 10_000,
  keepRecentMessages: 8,
};

export type WindowedMessages<T> = {
  keep: T[];
  truncated: number;
  droppedOlderCount: number;
  totalTokens: number;
};

export function countMessageTokens(text: string): number {
  return countTokens(text);
}

export function applySlidingWindow<
  T extends { role: string; parts?: Array<{ type: string; text?: string }> },
>(
  messages: T[],
  config: SlidingWindowConfig = DEFAULT_WINDOW_CONFIG
): WindowedMessages<T> {
  const availableTokens = config.maxTokens - config.reservedSystemTokens;
  const userMessages = messages.filter((m) => m.role === "user");
  const totalEstimate = estimateMessagesTokens(messages);
  // Prune either by turn count or when the estimated payload (including tool
  // inputs/outputs, which dominate long tool-task histories) approaches the
  // context budget.
  const exceedsTurnCount = userMessages.length > config.keepRecentMessages;
  const exceedsTokenBudget = totalEstimate > availableTokens * 0.8;
  const shouldPrune = exceedsTurnCount || exceedsTokenBudget;

  if (!shouldPrune) {
    return {
      keep: messages,
      truncated: 0,
      droppedOlderCount: 0,
      totalTokens: totalEstimate,
    };
  }

  const systemMessages = messages.filter((m) => m.role === "system");
  const nonSystemMessages = messages.filter((m) => m.role !== "system");

  const recentMessages: T[] = [];
  let recentTokenCount = 0;

  for (let i = nonSystemMessages.length - 1; i >= 0; i--) {
    const msg = nonSystemMessages[i];
    const tokens = estimateMessageTokens(msg);
    if (recentTokenCount + tokens <= availableTokens * 0.6) {
      recentMessages.unshift(msg);
      recentTokenCount += tokens;
    } else {
      break;
    }
  }

  // A single oversized newest message (e.g. a huge pasted document) can
  // overflow the entire recent budget on its own, collapsing `recentMessages`
  // to zero and leaving the model with no query at all. Always retain at
  // least the last user turn as a floor — even if it then exceeds the budget,
  // a request without the user query is meaningless. `slice` with a -1 index
  // degrades to the last message when no user message exists.
  if (recentMessages.length === 0 && nonSystemMessages.length > 0) {
    let lastUserIndex = -1;
    for (let i = nonSystemMessages.length - 1; i >= 0; i--) {
      if (nonSystemMessages[i].role === "user") {
        lastUserIndex = i;
        break;
      }
    }
    recentMessages.push(...nonSystemMessages.slice(lastUserIndex));
  }

  const droppedOlder = nonSystemMessages.length - recentMessages.length;
  const older = nonSystemMessages.slice(0, droppedOlder);

  // Only turn-count pruning can keep an intact leading user turn as context.
  // When pruning is driven by the token budget, an oversized early turn (e.g.
  // a huge tool output) can overflow the greedy accumulation above, leaving a
  // gap in `older`. Rescuing an even-older user message across that gap would
  // surface an orphaned user turn with no matching reply, so skip the
  // oldest-kept boundary walk in that case.
  const olderToKeep = exceedsTokenBudget
    ? []
    : older.slice(backtrackOldestUserIndex(older));

  const olderToDrop = older.slice(0, older.length - olderToKeep.length);

  const keep = [...systemMessages, ...olderToKeep, ...recentMessages];
  const totalTokens = estimateMessagesTokens(keep);

  return {
    keep,
    truncated: estimateMessagesTokens(olderToDrop),
    droppedOlderCount: olderToDrop.length,
    totalTokens,
  };
}

function estimateMessagesTokens<
  T extends { role: string; parts?: Array<{ type: string; text?: string }> },
>(messages: T[]): number {
  let total = 0;
  for (const msg of messages) {
    total += estimateMessageTokens(msg);
  }
  return total;
}

function backtrackOldestUserIndex<
  T extends { role: string; parts?: Array<{ type: string; text?: string }> },
>(older: T[]): number {
  for (let i = older.length - 1; i >= 0; i--) {
    if (older[i].role === "user") {
      return i;
    }
  }
  return 0;
}

function estimateMessageTokens<
  T extends { role: string; parts?: Array<{ type: string; text?: string }> },
>(msg: T): number {
  let text = `${msg.role}: `;
  let extra = 0;
  if (msg.parts) {
    for (const part of msg.parts) {
      if (part.type === "text" && part.text) {
        text += `${part.text} `;
        continue;
      }
      // Attachments consume provider context even though they are not text.
      if (part.type === "file") {
        extra += 1000;
        continue;
      }
      // data-* parts are UI-only and never reach the model; step-start is
      // zero-content; reasoning/thinking parts are stripped before the model
      // request (see route.ts) so they never consume provider context either.
      // Everything else (tool-input/tool-output/…) does reach the provider and
      // dominates long tool-task histories, so estimate from serialized length
      // instead of skipping it.
      if (
        part.type.startsWith("data-") ||
        part.type === "step-start" ||
        part.type === "reasoning" ||
        part.type.startsWith("reasoning-")
      ) {
        continue;
      }
      const serialized = JSON.stringify(part) ?? "";
      extra += Math.ceil(serialized.length / 3);
    }
  }
  return countTokens(text) + extra + 4;
}
