"use client";

import { useSyncExternalStore } from "react";
import {
  CitationProvider,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message";
import { useDataStream } from "@/components/chat/data-stream-provider";
import { PreviewAttachment } from "@/components/chat/preview-attachment";
import { publishedCaseUrl } from "@/components/chat/published-files";
import { RagRetrievalDisplay } from "@/components/chat/rag-retrieval-display";
import { SandboxExecutionDisplay } from "@/components/chat/sandbox-execution-display";
import type { CaseMessage } from "@/lib/cases/types";
import type { RagRetrievalInfo } from "@/lib/types";
import { cn, sanitizeText } from "@/lib/utils";

const subscribeToMount = () => () => undefined;

function displayFilePath(filePath: string): string {
  const segments = filePath.split("/");
  return segments.slice(-2).join("/") || filePath;
}

function getToolFileLabel(filePath?: string): string {
  if (!filePath) {
    return "读取文件";
  }
  const segments = filePath.split("/");
  const fileName = segments.at(-1) || filePath;
  return `已读取 ${fileName}`;
}

type CitationRecord = {
  title?: string;
  content: string;
  score: number;
  url?: string;
  metadata?: Record<string, unknown>;
};

export function CaseMessageList({
  messages,
  ragInfo,
  caseCode,
  chatId,
  workspaceId,
}: {
  messages: CaseMessage[];
  ragInfo?: RagRetrievalInfo;
  caseCode?: string;
  /** Source chat session id, kept for traceability */
  chatId?: string;
  /** Case-owned workspace container id — preferred for resolving linked files */
  workspaceId?: string;
}) {
  const isMounted = useSyncExternalStore(
    subscribeToMount,
    () => true,
    () => false
  );
  const { setRagPreview, setActiveSidePanel, setWorkspaceSelectedFile } =
    useDataStream();

  // Resolve workspace files from the case-owned (copied) workspace when
  // present, otherwise fall back to the original chat's live workspace.
  const containerId = workspaceId ?? chatId;

  if (!isMounted) {
    return null;
  }

  const records: CitationRecord[] = ragInfo
    ? [
        ...(ragInfo.mergedRecords ?? ragInfo.records).map((r) => ({
          title: r.title,
          content: r.content,
          score: r.score,
          metadata: r.metadata,
        })),
        ...(ragInfo.webResults ?? []).map((r) => ({
          title: r.title,
          content: r.content,
          score: r.score,
          url: r.url,
        })),
      ]
    : [];

  const openRecordPreview = (record: CitationRecord) => {
    if (record.url) {
      window.open(record.url, "_blank", "noopener,noreferrer");
      return;
    }
    const fileId =
      (record.metadata?.file_id as string) ??
      (record.metadata?.fileId as string);
    if (fileId) {
      setRagPreview({ fileId, title: record.title ?? "知识库文件" });
    }
  };

  // Open a `/workspace/...` inline code reference. Resolve to the case-owned
  // workspace (or the source chat), falling back to a published static case
  // file when no live workspace exists.
  const handleOpenWorkspaceFile = (href: string) => {
    if (containerId) {
      // Open in the workspace side panel, mirroring the main chat behaviour.
      let rel = href;
      if (rel.startsWith(`/workspace/${containerId}/`)) {
        rel = rel.slice(`/workspace/${containerId}/`.length);
      } else if (rel.startsWith("/workspace/")) {
        rel = rel.slice("/workspace/".length);
        const slash = rel.indexOf("/");
        if (slash >= 0 && rel.slice(0, slash) === containerId) {
          rel = rel.slice(slash + 1);
        }
      } else if (rel.startsWith("/")) {
        rel = rel.slice(1);
      }
      const decoded = rel
        .split("/")
        .filter(Boolean)
        .map((segment) => decodeURIComponent(segment))
        .join("/");
      setActiveSidePanel("workspace");
      setWorkspaceSelectedFile(decoded);
      return;
    }
    const basename = href.split("/").filter(Boolean).pop() ?? href;
    const url = publishedCaseUrl(basename);
    if (url) {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <div className="flex flex-col gap-5 md:gap-7">
      {messages.map((message, index) => {
        const isUser = message.role === "user";

        // Extract [File: ...] text parts as attachment info
        const fileAttachments = (message.parts ?? [])
          .filter(
            (part): part is { type: "text"; text: string } =>
              part.type === "text" &&
              /^\[File: ([^\]]+)\]$/.test(part.text ?? "")
          )
          .map((part) => {
            const match = part.text.match(/^\[File: ([^\]]+)\]$/);
            const name = match ? match[1] : "file";
            const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
            // With a case-owned (or source-chat) workspace resolve the live
            // copy; otherwise (static case) the published file under public/cases/<code>/.
            const url =
              containerId != null
                ? `${base}/workspace/${containerId}/${name
                    .split("/")
                    .map(encodeURIComponent)
                    .join("/")}`
                : `${base}/cases/${caseCode ?? ""}/${name
                    .split("/")
                    .map(encodeURIComponent)
                    .join("/")}`;
            return {
              name,
              contentType: "application/octet-stream",
              url,
            };
          });

        return (
          <div
            className={cn(
              "group flex w-full max-w-full flex-col gap-2",
              isUser ? "items-end" : "items-start"
            )}
            key={`${message.role}-${index}`}
          >
            {fileAttachments.length > 0 && (
              <div
                className="flex flex-col items-end gap-1.5"
                data-testid="message-attachments"
              >
                <div className="flex flex-row justify-end gap-2">
                  {fileAttachments.map((attachment, ai) => (
                    <PreviewAttachment
                      attachment={attachment}
                      key={`${attachment.url}-${attachment.name}-${ai}`}
                      onPreview={() => handleOpenWorkspaceFile(attachment.url)}
                    />
                  ))}
                </div>
                <span className="text-[10px] text-muted-foreground/70">
                  📎 {fileAttachments.length} 个附件
                </span>
              </div>
            )}
            <MessageContent
              className={cn("text-[13px] leading-[1.65]", {
                "w-fit max-w-[min(85%,600px)] overflow-hidden break-words rounded-2xl rounded-br-lg border border-border/30 bg-gradient-to-br from-secondary to-muted px-3.5 py-2 shadow-[var(--shadow-card)]":
                  isUser,
              })}
            >
              {message.parts?.map((part, pi) => {
                if (part.type === "text") {
                  const text = part.text ?? "";
                  if (!text || text.startsWith("[File:")) {
                    return null;
                  }
                  return (
                    <CitationProvider
                      key={`${index}-${pi}`}
                      onCitationClick={openRecordPreview}
                      records={records}
                    >
                      <MessageResponse onOpenFile={handleOpenWorkspaceFile}>
                        {sanitizeText(text)}
                      </MessageResponse>
                    </CitationProvider>
                  );
                }

                if (part.type === "tool-file") {
                  const fileName =
                    part.name ?? part.url?.split("/").pop() ?? "";
                  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
                  // The stored url points at the source workspace; resolve it into
                  // the case-owned (or source-chat) workspace instead.
                  const fileUrl = containerId
                    ? `${base}/workspace/${containerId}/${fileName
                        .split("/")
                        .map(encodeURIComponent)
                        .join("/")}`
                    : part.url;
                  return (
                    <div
                      className="flex flex-col items-start gap-1.5"
                      key={`${index}-${pi}`}
                    >
                      <div className="flex flex-row gap-2">
                        <PreviewAttachment
                          attachment={{
                            name: fileName,
                            contentType:
                              part.mediaType ?? "application/octet-stream",
                            url: fileUrl ?? "",
                          }}
                          onPreview={() => handleOpenWorkspaceFile(fileUrl ?? "")}
                        />
                      </div>
                    </div>
                  );
                }

                if (part.type === "tool-read") {
                  return (
                    <SandboxExecutionDisplay
                      chatId={containerId}
                      description={getToolFileLabel(part.input?.filePath)}
                      isLoading={false}
                      key={`${index}-${pi}`}
                      output={
                        part.output?.success
                          ? {
                              success: true,
                              output: part.output.content ?? "",
                            }
                          : {
                              success: false,
                              output: "",
                              error: "读取失败",
                            }
                      }
                      snippet={displayFilePath(part.input?.filePath ?? "")}
                      variant="file"
                    />
                  );
                }

                if (part.type === "tool-runShell") {
                  return (
                    <SandboxExecutionDisplay
                      chatId=""
                      description={part.input?.command
                        ?.split("&&")
                        .pop()
                        ?.trim()}
                      isLoading={false}
                      key={`${index}-${pi}`}
                      output={{
                        success: part.output?.success ?? true,
                        output: part.output?.output ?? "",
                      }}
                      snippet={part.input?.command ?? ""}
                      variant="shell"
                    />
                  );
                }

                if (part.type === "tool-retrieveKnowledge") {
                  return (
                    <RagRetrievalDisplay
                      animate={false}
                      info={
                        ragInfo ?? {
                          userMessageId: "",
                          query: part.input?.query ?? "",
                          resultCount: part.output?.resultCount ?? 0,
                          reranked: false,
                          records: [],
                          filteredOutRecords: [],
                        }
                      }
                      isPending={false}
                      key={`${index}-${pi}`}
                    />
                  );
                }

                if (part.type === "tool-executePython") {
                  return (
                    <SandboxExecutionDisplay
                      chatId={containerId}
                      description={part.input?.description}
                      isLoading={false}
                      key={`${index}-${pi}`}
                      output={{
                        success: part.output?.success ?? true,
                        output: part.output?.output ?? "",
                        error: part.output?.error,
                        imageUrls: part.output?.imageUrls,
                      }}
                      snippet={part.input?.code ?? ""}
                      variant="python"
                    />
                  );
                }

                if (part.type === "tool-write") {
                  const filePath = part.input?.filePath ?? "";
                  const fileName = filePath.split("/").pop() ?? filePath;
                  const isHtml = /\.html?$/i.test(fileName);
                  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
                  // Prefer linking the case-owned (or source-chat) workspace
                  // file. Only fall back to a published static copy when no
                  // live workspace exists.
                  const fileUrl = containerId
                    ? `${base}/workspace/${containerId}/${filePath
                        .split("/")
                        .map(encodeURIComponent)
                        .join("/")}`
                    : isHtml && caseCode
                      ? `${base}/cases/${caseCode}/${fileName}`
                      : undefined;

                  return (
                    <SandboxExecutionDisplay
                      chatId={containerId}
                      description={fileName}
                      fileLabel={isHtml ? "预览报告" : "查看/下载文件"}
                      fileUrl={fileUrl}
                      isLoading={false}
                      key={`${index}-${pi}`}
                      output={{
                        success: part.output?.success ?? true,
                        output: part.output?.bytesWritten
                          ? `写入 ${part.output.bytesWritten} 字节`
                          : "",
                        error: part.output?.error,
                      }}
                      snippet={filePath}
                      variant="write"
                    />
                  );
                }

                return null;
              })}

              {(!message.parts || message.parts.length === 0) && (
                <MessageResponse onOpenFile={handleOpenWorkspaceFile}>
                  {message.content}
                </MessageResponse>
              )}
            </MessageContent>
          </div>
        );
      })}
    </div>
  );
}
