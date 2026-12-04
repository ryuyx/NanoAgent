"use client";

import type { UseChatHelpers } from "@ai-sdk/react";
import { deleteTrailingMessages } from "@/app/(chat)/actions";
import type { ChatMessage } from "@/lib/types";
import { generateUUID } from "@/lib/utils";

export async function submitEditedMessage({
  message,
  text,
  setMessages,
  regenerate,
}: {
  message: ChatMessage;
  text: string;
  setMessages: UseChatHelpers<ChatMessage>["setMessages"];
  regenerate: UseChatHelpers<ChatMessage>["regenerate"];
}) {
  await deleteTrailingMessages({ id: message.id });

  // Generate a new id for the edited message. deleteTrailingMessages soft-deletes
  // the original (sets deletedAt) but the row — and its unique `code` — remain.
  // Re-inserting with the same code in the chat route's saveMessages would
  // violate the unique constraint, surfacing as "Something went wrong".
  const editedMessageId = generateUUID();

  setMessages((messages) => {
    const index = messages.findIndex((m) => m.id === message.id);
    if (index === -1) {
      return messages;
    }

    return [
      ...messages.slice(0, index),
      {
        ...message,
        id: editedMessageId,
        parts: [{ type: "text" as const, text }],
      },
    ];
  });

  regenerate();
}
