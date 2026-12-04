import type { UseChatHelpers } from "@ai-sdk/react";
import { ArrowDownIcon, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { useMessages } from "@/hooks/use-messages";
import type { ChatMessage } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useDataStream } from "./data-stream-provider";
import { Greeting } from "./greeting";
import { PreviewMessage, ThinkingMessage } from "./message";
import type { UIVote } from "./message-actions";

type MessagesProps = {
  addToolApprovalResponse: UseChatHelpers<ChatMessage>["addToolApprovalResponse"];
  chatId: string;
  status: UseChatHelpers<ChatMessage>["status"];
  votes: UIVote[] | undefined;
  messages: ChatMessage[];
  setMessages: UseChatHelpers<ChatMessage>["setMessages"];
  regenerate: UseChatHelpers<ChatMessage>["regenerate"];
  isReadonly: boolean;
  isArtifactVisible: boolean;
  isLoading?: boolean;
  selectedModelId: string;
  onEditMessage?: (message: ChatMessage) => void;
};

function PureMessages({
  addToolApprovalResponse,
  chatId,
  status,
  votes,
  messages,
  setMessages,
  regenerate,
  isReadonly,
  isArtifactVisible,
  isLoading,
  selectedModelId: _selectedModelId,
  onEditMessage,
}: MessagesProps) {
  const {
    containerRef: messagesContainerRef,
    endRef: messagesEndRef,
    isAtBottom,
    scrollToBottom,
    hasSentMessage,
    reset,
  } = useMessages({
    status,
  });

  const { ragRetrievalMap, llmRetryStatus, llmFailed, setLlmFailed } =
    useDataStream();

  const ragRetrievalMapFromMessages = useMemo(() => {
    const map = new Map<
      string,
      typeof ragRetrievalMap extends Map<string, infer T> ? T : never
    >();

    for (const message of messages) {
      for (const part of message.parts) {
        if (part.type !== "data-rag-retrieval") {
          continue;
        }
        const ragInfo = part.data;
        if (ragInfo?.userMessageId) {
          map.set(ragInfo.userMessageId, ragInfo);
        }
      }
    }

    return map;
  }, [messages, ragRetrievalMap]);

  const prevChatIdRef = useRef(chatId);
  useEffect(() => {
    if (prevChatIdRef.current !== chatId) {
      prevChatIdRef.current = chatId;
      reset();
    }
  }, [chatId, reset]);

  return (
    <div className="relative flex-1 bg-background">
      {messages.length === 0 && !isLoading && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <Greeting />
        </div>
      )}
      <div
        className={cn(
          "absolute inset-0 touch-pan-y overflow-y-auto",
          messages.length > 0 ? "bg-background" : "bg-transparent"
        )}
        ref={messagesContainerRef}
        style={isArtifactVisible ? { scrollbarWidth: "none" } : undefined}
      >
        <div className="mx-auto flex min-h-full min-w-0 max-w-4xl flex-col gap-5 px-2 py-6 md:gap-7 md:px-4">
          {messages.map((message, index) => {
            const isLastStreaming =
              status === "streaming" && messages.length - 1 === index;
            // Find the user message that immediately precedes this assistant message
            const prevUserMessage =
              message.role === "assistant"
                ? messages
                    .slice(0, index)
                    .reverse()
                    .find((m) => m.role === "user")
                : undefined;
            // Only show RAG info on the LAST assistant message after a given user message.
            // When a model uses tool calls, the SDK produces multiple assistant messages
            // (one per step). Showing on the last ensures the RAG card appears together
            // with the final text response, not on an intermediate tool-call block.
            const isLastAssistantAfterUser =
              message.role === "assistant" &&
              prevUserMessage !== undefined &&
              !messages.slice(index + 1).some((m) => {
                if (m.role !== "assistant") {
                  return false;
                }
                const mPrev = messages
                  .slice(0, messages.indexOf(m))
                  .reverse()
                  .find((m2) => m2.role === "user");
                return mPrev?.id === prevUserMessage.id;
              });
            const ragInfo = prevUserMessage
              ? (ragRetrievalMap.get(prevUserMessage.id) ??
                ragRetrievalMapFromMessages.get(prevUserMessage.id))
              : undefined;
            const isFailedLast =
              message.role === "assistant" &&
              index === messages.length - 1 &&
              llmFailed;
            return (
              <div
                className={cn("gap-3", isFailedLast && "flex items-center")}
                key={message.id}
              >
                <div className={cn(isFailedLast && "min-w-0 flex-1")}>
                  <PreviewMessage
                    addToolApprovalResponse={addToolApprovalResponse}
                    canRetry={
                      message.role === "assistant" &&
                      index === messages.length - 1 &&
                      status !== "streaming" &&
                      status !== "submitted"
                    }
                    chatId={chatId}
                    isLoading={isLastStreaming}
                    isReadonly={isReadonly}
                    message={message}
                    onEdit={onEditMessage}
                    ragInfo={ragInfo}
                    regenerate={regenerate}
                    requiresScrollPadding={
                      hasSentMessage && index === messages.length - 1
                    }
                    setMessages={setMessages}
                    vote={
                      votes
                        ? votes.find((vote) => vote.messageId === message.id)
                        : undefined
                    }
                  />
                </div>
                {isFailedLast && (
                  <button
                    className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-5 text-sm font-medium text-amber-700 shadow-md transition-colors hover:bg-amber-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/70"
                    data-testid="message-retry-visible"
                    disabled={status === "streaming" || status === "submitted"}
                    onClick={() => {
                      setLlmFailed(false);
                      regenerate();
                    }}
                    type="button"
                  >
                    <RefreshCw className="size-4" />
                    重试
                  </button>
                )}
              </div>
            );
          })}

          {status === "submitted" && messages.at(-1)?.role !== "assistant" && (
            <ThinkingMessage />
          )}

          {llmRetryStatus && (
            <div className="flex justify-start">
              <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-300">
                <RefreshCw className="size-3.5 animate-spin" />
                <span>
                  模型暂时繁忙，正在自动重试（{llmRetryStatus.attempt}/
                  {llmRetryStatus.maxAttempts}）…
                </span>
              </div>
            </div>
          )}

          <div
            className="min-h-[24px] min-w-[24px] shrink-0"
            ref={messagesEndRef}
          />
        </div>
      </div>

      <button
        aria-label="Scroll to bottom"
        className={`absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 items-center rounded-full border border-border/50 bg-card/90 px-3.5 shadow-[var(--shadow-float)] backdrop-blur-lg transition-all duration-200 h-7 text-[10px] ${
          isAtBottom
            ? "pointer-events-none scale-90 opacity-0"
            : "pointer-events-auto scale-100 opacity-100"
        }`}
        onClick={() => scrollToBottom("smooth")}
        type="button"
      >
        <ArrowDownIcon className="size-3 text-muted-foreground" />
      </button>
    </div>
  );
}

export const Messages = PureMessages;
