"use client";
import type { UseChatHelpers } from "@ai-sdk/react";
import { type ReactNode, useCallback } from "react";
import { useArtifact, useArtifactSelector } from "@/hooks/use-artifact";
import type { ChatMessage, RagRetrievalInfo } from "@/lib/types";
import { cn, sanitizeText } from "@/lib/utils";
import {
  CitationProvider,
  MessageContent,
  MessageResponse,
} from "../ai-elements/message";
import { Shimmer } from "../ai-elements/shimmer";
import { useDataStream } from "./data-stream-provider";
import { DocumentPreview } from "./document-preview";
import { SparklesIcon } from "./icons";
import type { UIVote } from "./message-actions";
import { MessageActions } from "./message-actions";
import { MessageReasoning } from "./message-reasoning";
import { PreviewAttachment } from "./preview-attachment";
import { QuestionToolApproval } from "./question-tool-approval";
import { RagRetrievalDisplay } from "./rag-retrieval-display";
import { SandboxExecutionDisplay } from "./sandbox-execution-display";
import type { SkillOutput } from "./skill-display";
import { SkillDisplay } from "./skill-display";
import type { TodoInfo } from "./todo-list-display";
import { TodoListDisplay } from "./todo-list-display";
import type { WebSearchOutput } from "./web-search-display";
import { WebSearchDisplay } from "./web-search-display";

function workspaceFileUrl(filePath: string | undefined, chatId: string) {
  if (!filePath?.startsWith("/workspace/")) {
    return undefined;
  }

  const relativePath = filePath.slice("/workspace/".length);
  if (!relativePath) {
    return undefined;
  }

  const pathWithChatId = relativePath.startsWith(`${chatId}/`)
    ? relativePath
    : `${chatId}/${relativePath}`;
  const encodedPath = pathWithChatId
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  return `/workspace/${encodedPath}`;
}

function displayLastPathSegments(filePath: string | undefined, count = 2) {
  if (!filePath) {
    return undefined;
  }

  const normalized = filePath.startsWith("/workspace/")
    ? filePath.slice("/workspace/".length)
    : filePath;
  const segments = normalized.split("/").filter(Boolean);

  return segments.slice(-count).join("/") || filePath;
}

const PurePreviewMessage = ({
  addToolApprovalResponse,
  chatId,
  message,
  vote,
  isLoading,
  setMessages: _setMessages,
  regenerate,
  isReadonly,
  requiresScrollPadding: _requiresScrollPadding,
  onEdit,
  ragInfo,
  canRetry,
}: {
  addToolApprovalResponse: UseChatHelpers<ChatMessage>["addToolApprovalResponse"];
  chatId: string;
  message: ChatMessage;
  vote: UIVote | undefined;
  isLoading: boolean;
  setMessages: UseChatHelpers<ChatMessage>["setMessages"];
  regenerate: UseChatHelpers<ChatMessage>["regenerate"];
  isReadonly: boolean;
  requiresScrollPadding: boolean;
  onEdit?: (message: ChatMessage) => void;
  ragInfo?: RagRetrievalInfo;
  canRetry?: boolean;
}) => {
  const isArtifactVisible = useArtifactSelector((a) => a.isVisible);
  const { setArtifact } = useArtifact();

  // 从 file 类型和 text 类型的 [File:...] 块中提取附件信息
  const attachmentsFromMessage = message.parts.filter(
    (part) => part.type === "file"
  );

  // 解析 text 类型中的 [File: name] 块
  const fileInfoFromText = message.parts
    .filter(
      (part): part is { type: "text"; text: string } =>
        part.type === "text" && part.text?.startsWith("[File:")
    )
    .map((part) => {
      const match = part.text.match(/^\[File: ([^\]]+)\]$/);
      const name = match ? match[1] : "file";
      return {
        name,
        contentType: "application/octet-stream",
        url: `/workspace/${name}`,
      };
    });

  // 合并所有附件，file 类型的 part 优先，text 中同名的去重
  const filePartNames = new Set(
    attachmentsFromMessage.map(
      (a) => a.filename ?? a.url.split("/").pop() ?? a.url
    )
  );
  const allAttachments = [
    ...attachmentsFromMessage.map((a) => ({
      name: a.filename ?? "file",
      contentType: a.mediaType ?? "application/octet-stream",
      url: a.url,
    })),
    ...fileInfoFromText.filter((f) => {
      const name = f.url.split("/").pop() ?? f.name;
      return !filePartNames.has(name);
    }),
  ];

  const { setRagPreview, setActiveSidePanel, setWorkspaceSelectedFile } =
    useDataStream();

  const handleOpenWorkspaceFile = useCallback(
    (href: string) => {
      // Accept both urlTransform-rewritten (/workspace/{chatId}/path) and raw
      // (/workspace/path or bare /path) forms. Resolve to a path relative to
      // this chat's workspace directory.
      let rel = href;
      if (rel.startsWith(`/workspace/${chatId}/`)) {
        rel = rel.slice(`/workspace/${chatId}/`.length);
      } else if (rel.startsWith("/workspace/")) {
        rel = rel.slice("/workspace/".length);
        // If a chatId segment follows, strip it.
        const slash = rel.indexOf("/");
        if (slash >= 0 && rel.slice(0, slash) === chatId) {
          rel = rel.slice(slash + 1);
        }
      } else if (rel.startsWith("/")) {
        rel = rel.slice(1);
      }
      const decoded = rel
        .split("/")
        .map((segment) => decodeURIComponent(segment))
        .join("/");

      setActiveSidePanel("workspace");
      setWorkspaceSelectedFile(decoded);
    },
    [chatId, setActiveSidePanel, setWorkspaceSelectedFile]
  );

  const isUser = message.role === "user";
  const isAssistant = message.role === "assistant";

  const hasAnyContent = message.parts?.some(
    (part) =>
      (part.type === "text" &&
        part.text?.trim().length > 0 &&
        !part.text.startsWith("[File:")) ||
      (part.type === "reasoning" &&
        "text" in part &&
        part.text?.trim().length > 0) ||
      part.type.startsWith("tool-")
  );
  const isThinking = isAssistant && isLoading && !hasAnyContent;

  const attachments = allAttachments.length > 0 && (
    <div
      className="flex flex-col items-end gap-1.5"
      data-testid={"message-attachments"}
    >
      <div className="flex flex-row justify-end gap-2">
        {allAttachments.map((attachment) => (
          <PreviewAttachment
            attachment={{
              name: attachment.name,
              contentType: attachment.contentType,
              url: attachment.url,
            }}
            key={`${attachment.url}-${attachment.name}`}
            onPreview={() => handleOpenWorkspaceFile(attachment.url)}
          />
        ))}
      </div>
      {allAttachments.length > 0 && (
        <span className="text-[10px] text-muted-foreground/70">
          📎 {allAttachments.length} 个附件
        </span>
      )}
    </div>
  );

  const sandboxToolTypes = new Set([
    "tool-executePython",
    "tool-read",
    "tool-write",
    "tool-edit",
    "tool-runShell",
  ]);

  const isSkippable = (part: { type: string; [k: string]: unknown }) => {
    if (part.type === "step-start") return true;
    if (part.type === "text") {
      const text = (part as { text?: string }).text ?? "";
      return text.trim() === "" || text.startsWith("[File:");
    }
    return false;
  };

  const parts = (() => {
    if (!message.parts) return null;

    const result: ReactNode[] = [];
    let i = 0;

    while (i < message.parts.length) {
      const part = message.parts[i];
      const { type } = part;

      if (isSkippable(part)) {
        i++;
        continue;
      }

      if (sandboxToolTypes.has(type)) {
        // collect consecutive sandbox tool parts, skipping ignorable parts in between
        const group: typeof message.parts = [];
        while (i < message.parts.length) {
          if (sandboxToolTypes.has(message.parts[i].type)) {
            group.push(message.parts[i]);
            i++;
          } else if (isSkippable(message.parts[i])) {
            i++;
          } else {
            break;
          }
        }

        if (group.length === 1) {
          // single tool — render as-is (existing pill)
          result.push(
            renderToolPart(group[0], `message-${message.id}-part-single-0`)
          );
        } else {
          // group — render merged pills with connectors
          const groupStartIdx = i - group.length;
          result.push(
            <div
              className="w-full max-w-[min(100%,600px)]"
              key={`timeline-group-${message.id}-${groupStartIdx}`}
            >
              {group.map((groupPart, gi) => {
                const idx = groupStartIdx + gi;
                const isFirst = gi === 0;
                const isLast = gi === group.length - 1;
                const pos = isFirst ? "first" : isLast ? "last" : "middle";
                const containerClass =
                  pos === "first"
                    ? "z-20"
                    : pos === "middle"
                      ? "z-10 -mt-px"
                      : "-mt-px";
                const borderClass: Record<string, string> = {
                  first: "rounded-t-lg rounded-b-none border-b-0",
                  middle: "rounded-none border-t-0 border-b-0",
                  last: "rounded-b-lg rounded-t-none border-t-0",
                };
                return renderToolPart(
                  groupPart,
                  `message-${message.id}-part-group-${idx}`,
                  {
                    borderClass: borderClass[pos],
                    containerClassName: containerClass,
                  }
                );
              })}
            </div>
          );
        }
      } else {
        // non-sandbox tool — render normally
        const key = `message-${message.id}-part-${i}`;
        result.push(renderToolPart(part, key));
        i++;
      }
    }

    return result;

    function renderToolPart(
      part: ChatMessage["parts"][number],
      key: string,
      toolProps?: {
        borderClass?: string;
        containerClassName?: string;
      }
    ): ReactNode {
      const { type } = part;

      if (type === "reasoning") {
        // 每段思考在其自身时间线位置独立渲染（ReAct 多步时每步一段），
        // 空段跳过。此前所有思考被合并到第一段位置，导致后续步骤的
        // 思考块不显示。
        const reasoningText = part.text ?? "";
        if (!reasoningText.trim()) {
          return null;
        }
        return (
          <MessageReasoning
            isLoading={part.state === "streaming"}
            key={key}
            reasoning={reasoningText}
          />
        );
      }

      if (type === "text") {
        // Hide file context blocks injected for AI — not meant to be shown to the user
        if (part.text.startsWith("[File:")) {
          return null;
        }

        return (
          <MessageContent
            className={cn("text-sm leading-relaxed", {
              "w-fit max-w-[min(80%,56ch)] overflow-hidden break-words rounded-2xl rounded-br-lg border border-border/30 bg-gradient-to-br from-secondary to-muted px-3.5 py-2 shadow-[var(--shadow-card)]":
                message.role === "user",
            })}
            data-testid="message-content"
            key={key}
          >
            <CitationProvider
              onCitationClick={(record) => {
                const url = record.url;
                if (url) {
                  window.open(url, "_blank", "noopener,noreferrer");
                  return;
                }
                const fileId =
                  (record.metadata?.file_id as string | undefined) ||
                  (record.metadata?.fileId as string | undefined);
                if (fileId) {
                  setRagPreview({ fileId, title: record.title ?? "文件" });
                }
              }}
              records={[
                ...(ragInfo?.mergedRecords ?? ragInfo?.records ?? []),
                ...(ragInfo?.webResults?.map((r) => ({
                  title: r.title,
                  content: r.content,
                  score: r.score,
                  url: r.url,
                })) ?? []),
              ]}
            >
              <MessageResponse
                chatId={chatId}
                isAnimating={isLoading}
                onOpenFile={handleOpenWorkspaceFile}
              >
                {sanitizeText(part.text)}
              </MessageResponse>
            </CitationProvider>
          </MessageContent>
        );
      }

      if (type === ("tool-updateDocument" as string)) {
        const part_ = part as {
          type: string;
          toolCallId: string;
          output: { error?: unknown; [key: string]: unknown };
        };
        const { toolCallId } = part_;

        if (part_.output && "error" in part_.output) {
          return (
            <div
              className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-500 dark:bg-red-950/50"
              key={toolCallId}
            >
              Error updating document: {String(part_.output.error)}
            </div>
          );
        }

        return (
          <div className="relative" key={toolCallId}>
            <DocumentPreview
              args={{ ...part_.output, isUpdate: true } as never}
              isReadonly={isReadonly}
              result={part_.output as never}
            />
          </div>
        );
      }

      if (type === ("tool-retrieveKnowledge" as string)) {
        const part_ = part as {
          type: string;
          toolCallId: string;
          state: string;
          input: { query: string };
        };
        const { toolCallId, state, input } = part_;
        const isPending =
          state === "input-available" || state === "input-streaming";

        return (
          <RagRetrievalDisplay
            animate={isLoading}
            info={
              ragInfo ?? {
                userMessageId: "",
                query: input?.query ?? "",
                resultCount: 0,
                reranked: false,
                records: [],
                filteredOutRecords: [],
              }
            }
            isPending={isPending && isLoading}
            key={toolCallId}
          />
        );
      }

      if (type === ("tool-webSearch" as string)) {
        const part_ = part as {
          type: string;
          toolCallId: string;
          state: string;
          input: { query: string };
          output?: WebSearchOutput;
          errorText?: string;
        };
        const { toolCallId, state, input, output } = part_;
        const isPending =
          state === "input-available" || state === "input-streaming";

        return (
          <WebSearchDisplay
            animate={isLoading}
            isLoading={isPending && isLoading}
            key={toolCallId}
            output={output}
            query={input?.query ?? ""}
          />
        );
      }

      if (type === ("tool-executePython" as string)) {
        const part_ = part as {
          type: string;
          toolCallId: string;
          state: string;
          input: { code: string; description?: string };
          output?: {
            success: boolean;
            output: string;
            error?: string;
            imageUrls?: string[];
          };
        };
        const { toolCallId, state, input, output } = part_;
        const isPending =
          state === "input-available" || state === "input-streaming";

        return (
          <SandboxExecutionDisplay
            chatId={chatId}
            description={input?.description}
            isLoading={isPending && isLoading}
            key={toolCallId}
            output={output}
            snippet={input?.code ?? ""}
            variant="python"
            {...toolProps}
          />
        );
      }

      if (type === ("tool-read" as string)) {
        const part_ = part as {
          type: string;
          toolCallId: string;
          state: string;
          input?: { filePath?: string; offset?: number };
          output?: { success?: boolean; content?: string; error?: string };
          errorText?: string;
        };
        const { toolCallId, state, input, output, errorText } = part_;
        const isPending =
          state === "input-available" || state === "input-streaming";
        const displayPath = displayLastPathSegments(input?.filePath);

        return (
          <SandboxExecutionDisplay
            chatId={chatId}
            description={displayPath}
            isLoading={isPending && isLoading}
            key={toolCallId}
            output={
              output || errorText
                ? {
                    success: Boolean(output?.success) && !errorText,
                    output: "",
                    error: errorText ?? output?.error,
                  }
                : undefined
            }
            snippet={displayPath ?? ""}
            variant="file"
            {...toolProps}
          />
        );
      }

      if (type === ("tool-write" as string)) {
        const part_ = part as {
          type: string;
          toolCallId: string;
          state: string;
          input?: { filePath?: string };
          output?: {
            success?: boolean;
            filePath?: string;
            bytesWritten?: number;
            overwritten?: boolean;
            created?: boolean;
            error?: string;
          };
          errorText?: string;
        };
        const { toolCallId, state, input, output, errorText } = part_;
        const isPending =
          state === "input-available" || state === "input-streaming";
        const summary = output?.success
          ? `${output.created ? "已创建" : output.overwritten ? "已覆盖" : "已写入"}: ${output.filePath ?? input?.filePath ?? ""}\n查看/下载: ${workspaceFileUrl(output.filePath ?? input?.filePath, chatId) ?? "不可用"}\n写入字节: ${output.bytesWritten ?? 0}`
          : "";
        const fileUrl = workspaceFileUrl(
          output?.filePath ?? input?.filePath,
          chatId
        );

        return (
          <SandboxExecutionDisplay
            chatId={chatId}
            description={input?.filePath}
            fileUrl={output?.success ? fileUrl : undefined}
            isLoading={isPending && isLoading}
            key={toolCallId}
            output={
              output || errorText
                ? {
                    success: Boolean(output?.success) && !errorText,
                    output: summary,
                    error: errorText ?? output?.error,
                  }
                : undefined
            }
            snippet={input?.filePath ?? ""}
            variant="write"
            {...toolProps}
          />
        );
      }

      if (type === ("tool-edit" as string)) {
        const part_ = part as {
          type: string;
          toolCallId: string;
          state: string;
          input?: {
            filePath?: string;
            oldString?: string;
            newString?: string;
            replaceAll?: boolean;
          };
          output?: {
            success?: boolean;
            filePath?: string;
            replacements?: number;
            replaceAll?: boolean;
            error?: string;
          };
          errorText?: string;
        };
        const { toolCallId, state, input, output, errorText } = part_;
        const isPending =
          state === "input-available" || state === "input-streaming";
        const fileUrl = workspaceFileUrl(
          output?.filePath ?? input?.filePath,
          chatId
        );
        const summary = output?.success
          ? `已编辑: ${output.filePath ?? input?.filePath ?? ""}\n替换: ${output.replacements ?? 0} 处${output.replaceAll ? " (全部替换)" : ""}`
          : "";

        return (
          <SandboxExecutionDisplay
            chatId={chatId}
            description={input?.filePath}
            fileUrl={output?.success ? fileUrl : undefined}
            isLoading={isPending && isLoading}
            key={toolCallId}
            output={
              output || errorText
                ? {
                    success: Boolean(output?.success) && !errorText,
                    output: summary,
                    error: errorText ?? output?.error,
                  }
                : undefined
            }
            snippet={input?.filePath ?? ""}
            variant="edit"
            {...toolProps}
          />
        );
      }

      if (type === ("tool-runShell" as string)) {
        const part_ = part as {
          type: string;
          toolCallId: string;
          state: string;
          input: { command: string; description?: string };
          output?: { success: boolean; output: string; error?: string };
        };
        const { toolCallId, state, input, output } = part_;
        const isPending =
          state === "input-available" || state === "input-streaming";

        return (
          <SandboxExecutionDisplay
            chatId={chatId}
            description={input?.description}
            isLoading={isPending && isLoading}
            key={toolCallId}
            output={output}
            snippet={input?.command ?? ""}
            variant="shell"
            {...toolProps}
          />
        );
      }

      if (type === ("tool-question" as string)) {
        const part_ = part as {
          type: string;
          toolCallId: string;
          state: string;
          input: {
            header: string;
            questions: Array<{
              question: string;
              options: Array<{ label: string; description: string }>;
              multiple?: boolean;
            }>;
          };
          approval?: { id: string };
        };
        const { toolCallId, state, input, approval } = part_;

        if (state === "approval-requested" && approval?.id) {
          return (
            <QuestionToolApproval
              header={input?.header ?? ""}
              key={toolCallId}
              onApprove={(answers) => {
                addToolApprovalResponse({
                  id: approval.id,
                  approved: true,
                  reason: JSON.stringify(answers),
                });
              }}
              onDeny={() => {
                addToolApprovalResponse({
                  id: approval.id,
                  approved: false,
                  reason: "User skipped these questions",
                });
              }}
              questions={input?.questions ?? []}
            />
          );
        }

        if (state === "approval-responded" || state === "output-available") {
          const resp = part as {
            approval?: { approved?: boolean; reason?: string };
          };
          const reason = resp.approval?.reason ?? "";
          const wasApproved = resp.approval?.approved ?? true;
          let parsedAnswers: string[][] = [];
          try {
            parsedAnswers = JSON.parse(reason) as string[][];
          } catch {
            // reason is not JSON, use raw string
          }

          return (
            <div
              className="rounded-lg border bg-muted/30 p-3 text-muted-foreground text-sm"
              key={toolCallId}
            >
              {wasApproved ? (
                <div className="space-y-1">
                  <span className="font-medium">
                    {input?.header ?? "Decision"}:
                  </span>
                  {(input?.questions ?? []).map((q, qi) => (
                    <div className="text-xs" key={qi}>
                      {input.questions.length > 1 && (
                        <span className="font-medium">{q.question}: </span>
                      )}
                      {parsedAnswers[qi]?.join(", ") ?? "No answer"}
                    </div>
                  ))}
                </div>
              ) : (
                <span>Skipped</span>
              )}
            </div>
          );
        }

        return null;
      }

      if (type === ("tool-todo" as string)) {
        const part_ = part as {
          type: string;
          toolCallId: string;
          input?: { todos?: TodoInfo[] };
          output?: { todos?: TodoInfo[]; summary?: string };
        };
        const { toolCallId, input, output } = part_;

        // Only the latest todo snapshot in this message is the live plan —
        // earlier calls are superseded and would show stale in-progress items.
        const latestTodoCallId = (() => {
          for (let j = message.parts.length - 1; j >= 0; j--) {
            const p = message.parts[j] as {
              type?: string;
              toolCallId?: string;
            };
            if (p.type === "tool-todo") {
              return p.toolCallId;
            }
          }
          return undefined;
        })();
        if (toolCallId !== latestTodoCallId) {
          return null;
        }

        const todos = output?.todos ?? input?.todos;

        // Nothing streamed yet — render nothing until the first todos arrive.
        if (!todos) {
          return null;
        }

        return (
          <TodoListDisplay
            isStreaming={isLoading}
            key={toolCallId}
            todos={todos}
          />
        );
      }

      if (type === ("tool-skill" as string)) {
        const part_ = part as {
          type: string;
          toolCallId: string;
          state: string;
          input: { name: string };
          output?: SkillOutput;
          errorText?: string;
        };
        const { toolCallId, state, input, output, errorText } = part_;
        const isPending =
          state === "input-available" || state === "input-streaming";

        return (
          <SkillDisplay
            isLoading={isPending && isLoading}
            key={toolCallId}
            name={input?.name ?? ""}
            output={
              output || errorText
                ? {
                    ...(output ?? {
                      success: false,
                      name: input?.name ?? "",
                    }),
                    success: Boolean(output?.success) && !errorText,
                    message: errorText ?? output?.message,
                  }
                : undefined
            }
          />
        );
      }

      return null;
    } // renderToolPart
  })();

  const actions = !isReadonly && (
    <MessageActions
      chatId={chatId}
      isLoading={isLoading}
      key={`action-${message.id}`}
      message={message}
      onEdit={onEdit ? () => onEdit(message) : undefined}
      onRetry={canRetry ? () => regenerate() : null}
      vote={vote}
    />
  );

  const content = isThinking ? (
    <div className="flex h-[calc(13px*1.65)] items-center text-[13px] leading-[1.65]">
      <Shimmer className="font-medium" duration={1}>
        Thinking...
      </Shimmer>
    </div>
  ) : (
    <>
      {attachments}

      {parts}

      {/* Loading indicator shown after content when still streaming */}
      {isAssistant && isLoading && !isThinking && (
        <div className="flex items-center gap-2">
          <img
            alt="Generating..."
            className="size-6 shrink-0"
            src="/icons/loading.svg"
          />
        </div>
      )}

      {actions}
    </>
  );

  return (
    <div
      className={cn(
        "group/message w-full",
        !isAssistant && "animate-[fade-up_0.25s_cubic-bezier(0.22,1,0.36,1)]"
      )}
      data-role={message.role}
      data-testid={`message-${message.role}`}
    >
      <div
        className={cn(
          isUser ? "flex flex-col items-end gap-2" : "flex items-start gap-3"
        )}
      >
        {isAssistant && (
          <div className="flex h-[calc(13px*1.65)] shrink-0 items-center">
            <div className="flex size-7 items-center justify-center rounded-lg bg-muted/60 text-muted-foreground ring-1 ring-border/50">
              <SparklesIcon size={13} />
            </div>
          </div>
        )}
        {isAssistant ? (
          <div className="flex min-w-0 flex-1 flex-col gap-2">{content}</div>
        ) : (
          content
        )}
      </div>
    </div>
  );
};

export const PreviewMessage = PurePreviewMessage;

export const ThinkingMessage = () => {
  return (
    <div
      className="group/message w-full"
      data-role="assistant"
      data-testid="message-assistant-loading"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-[calc(13px*1.65)] shrink-0 items-center">
          <div className="flex size-7 items-center justify-center rounded-lg bg-muted/60 text-muted-foreground ring-1 ring-border/50">
            <SparklesIcon size={13} />
          </div>
        </div>

        <div className="flex h-[calc(13px*1.65)] items-center text-[13px] leading-[1.65]">
          <Shimmer className="font-medium" duration={1}>
            Thinking...
          </Shimmer>
        </div>
      </div>
    </div>
  );
};
