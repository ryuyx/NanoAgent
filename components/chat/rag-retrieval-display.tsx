"use client";

import {
  ChevronRightIcon,
  DatabaseIcon,
  DownloadIcon,
  GlobeIcon,
  Loader,
  SearchIcon,
  SparklesIcon,
  XCircleIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { RagRetrievalInfo } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Shimmer } from "../ai-elements/shimmer";
import { useDataStream } from "./data-stream-provider";

const LEGACY_DOWNLOAD_URL =
  process.env.NEXT_PUBLIC_LEGACY_RAG_DOWNLOAD_URL ?? "";

function getFileId(
  record: RagRetrievalInfo["records"][number]
): string | undefined {
  return (
    (record.metadata?.file_id as string) || (record.metadata?.fileId as string)
  );
}

function getKnowledgeBaseId(
  record: RagRetrievalInfo["records"][number]
): string {
  return (record.metadata?._knowledgeId as string) || "";
}

function FileDownloadLink({
  record,
}: {
  record: RagRetrievalInfo["records"][number];
}) {
  const [downloading, setDownloading] = useState(false);

  const fileId = getFileId(record);

  if (!fileId || !LEGACY_DOWNLOAD_URL) {
    return null;
  }

  const handleDownload = async () => {
    setDownloading(true);
    try {
      window.open(
        `${LEGACY_DOWNLOAD_URL}?fileId=${fileId}`,
        "_blank",
        "noopener,noreferrer"
      );
    } catch {
      // Download failure is non-critical
    } finally {
      setDownloading(false);
    }
  };

  return (
    <button
      className="ml-auto shrink-0 text-muted-foreground/60 hover:text-muted-foreground/80 transition-colors cursor-pointer"
      disabled={downloading}
      onClick={handleDownload}
      title="下载文件"
      type="button"
    >
      <DownloadIcon className="size-3" />
    </button>
  );
}

function TypewriterContent({
  content,
  className,
  animate = true,
}: {
  content: string;
  className?: string;
  animate?: boolean;
}) {
  const [displayed, setDisplayed] = useState("");
  const indexRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!animate) {
      setDisplayed(content);
      return;
    }

    indexRef.current = 0;
    setDisplayed("");

    timerRef.current = setInterval(() => {
      if (indexRef.current < content.length) {
        setDisplayed(content.slice(0, indexRef.current + 1));
        indexRef.current++;
      } else if (timerRef.current) clearInterval(timerRef.current);
    }, 30);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [content, animate]);

  if (!content) return null;

  return <p className={className}>{displayed}</p>;
}

export function RagRetrievalDisplay({
  info,
  animate = true,
  isPending = false,
}: {
  info: RagRetrievalInfo;
  animate?: boolean;
  isPending?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const { setRagPreview } = useDataStream();

  const getFileKey = (record: RagRetrievalInfo["records"][number]) =>
    (record.metadata?.file_id as string | undefined) ||
    (record.metadata?.fileId as string | undefined) ||
    record.title ||
    record.content;

  const displayRecords = info.mergedRecords?.length
    ? info.mergedRecords
    : info.records;
  const filteredCount = info.filteredOutRecords?.length ?? 0;
  const hasFilteredOut = filteredCount > 0;
  const passedCount = displayRecords.length;
  const totalCount = info.reranked
    ? new Set(
        [...info.records, ...(info.filteredOutRecords ?? [])].map(getFileKey)
      ).size
    : passedCount;
  const hasRagResults = passedCount > 0;
  const hasWebResults = (info.webResults?.length ?? 0) > 0;

  const [ragCount, setRagCount] = useState(0);
  useEffect(() => {
    if (!animate || !hasRagResults) {
      setRagCount(passedCount);
      return;
    }
    const target = passedCount;
    if (ragCount >= target) return;
    const step = Math.max(1, Math.floor((target - ragCount) / 8) || 1);
    const t = setTimeout(
      () => setRagCount((c) => Math.min(c + step, target)),
      60
    );
    return () => clearTimeout(t);
  }, [ragCount, passedCount, hasRagResults, animate]);

  const countLabel = [
    hasRagResults &&
      `知识库 ${info.reranked ? `${ragCount}/${totalCount}` : `${ragCount}`} 个文件`,
    hasWebResults && `网页 ${info.webResults?.length} 条`,
  ]
    .filter(Boolean)
    .join(" | ");

  const isCurrentlyPending = isPending && !hasRagResults;

  return (
    <div className="w-full max-w-[min(100%,600px)]">
      <button
        className={cn(
          "flex w-full items-center gap-2.5 rounded-lg border border-border/60 bg-muted/40 px-3.5 py-2.5 text-left text-sm transition-colors hover:bg-muted/60",
          expanded && "rounded-b-none border-b-0"
        )}
        onClick={() => setExpanded((v) => !v)}
        type="button"
      >
        <SearchIcon
          className={cn(
            "size-3.5 shrink-0",
            isCurrentlyPending
              ? "animate-pulse text-muted-foreground"
              : "text-muted-foreground"
          )}
        />
        <span className="shrink-0 text-muted-foreground text-xs">
          {isCurrentlyPending
            ? "检索知识库中…"
            : hasRagResults && hasWebResults
              ? "检索知识库 & 联网搜索"
              : hasWebResults
                ? "联网搜索"
                : "检索知识库"}
        </span>
        <span className="mx-0.5 shrink-0 text-border">|</span>
        <span className="min-w-0 flex-1 text-foreground/80 text-xs truncate">
          {isCurrentlyPending ? (
            <span className="flex items-center gap-1.5">
              <Loader className="size-3 animate-spin text-muted-foreground/70" />
              <Shimmer className="font-medium" duration={1}>
                {info.query || "搜索中…"}
              </Shimmer>
            </span>
          ) : (
            <TypewriterContent
              animate={animate}
              className="truncate"
              content={info.query}
            />
          )}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1.5 text-muted-foreground text-xs">
          {info.reranked && (
            <span className="flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] text-primary">
              <SparklesIcon className="size-2.5" />
              Reranked
            </span>
          )}
          {countLabel}
          <ChevronRightIcon
            className={cn(
              "size-3.5 transition-transform duration-200",
              expanded && "rotate-90"
            )}
          />
        </span>
      </button>

      {expanded && (
        <div className="rounded-b-xl border border-t-0 border-border/60 bg-muted/20 divide-y divide-border/40">
          {displayRecords.map((record, index) => {
            const fileId =
              (record.metadata?.file_id as string) ||
              (record.metadata?.fileId as string);
            return (
              <div
                className="px-2.5 py-1.5"
                key={`passed-${fileId ?? record.title ?? ""}-${index}`}
              >
                <div className="mb-0 flex items-center gap-1.5">
                  <DatabaseIcon className="size-3 shrink-0 text-muted-foreground/70" />
                  <button
                    className="truncate text-xs font-medium text-foreground/70 hover:text-foreground hover:underline transition-colors text-left cursor-pointer"
                    onClick={() =>
                      fileId &&
                      setRagPreview({
                        fileId,
                        title: record.title ?? `片段 ${index + 1}`,
                      })
                    }
                    type="button"
                  >
                    {record.title ?? `片段 ${index + 1}`}
                  </button>
                  {fileId && !getKnowledgeBaseId(record).startsWith("dify:") ? (
                    <FileDownloadLink record={record} />
                  ) : (
                    <span className="ml-auto shrink-0 text-[10px] text-muted-foreground/60">
                      {(record.score * 100).toFixed(0)}%
                    </span>
                  )}
                </div>
              </div>
            );
          })}

          {hasFilteredOut && (
            <>
              <div className="flex items-center gap-2 px-2.5 py-1 bg-muted/30">
                <XCircleIcon className="size-3 shrink-0 text-muted-foreground/50" />
                <span className="text-[10px] text-muted-foreground/60 uppercase tracking-wide">
                  Rerank 过滤 - 低于阈值（{filteredCount} 块）
                </span>
              </div>
              {info.filteredOutRecords?.map((record, index) => {
                const fileId =
                  (record.metadata?.file_id as string) ||
                  (record.metadata?.fileId as string);
                return (
                  <div
                    className="px-3.5 py-2.5 opacity-50"
                    key={`filtered-${record.title ?? ""}-${index}`}
                  >
                    <div className="mb-0 flex items-center gap-1.5">
                      <DatabaseIcon className="size-3 shrink-0 text-muted-foreground/50" />
                      <button
                        className="truncate text-xs font-medium text-foreground/50 line-through hover:text-foreground/70 hover:no-underline transition-colors text-left cursor-pointer"
                        onClick={() =>
                          fileId &&
                          setRagPreview({
                            fileId,
                            title: record.title ?? `片段 ${index + 1}`,
                          })
                        }
                        type="button"
                      >
                        {record.title ?? `片段 ${index + 1}`}
                      </button>
                      {fileId &&
                      !getKnowledgeBaseId(record).startsWith("dify:") ? (
                        <FileDownloadLink record={record} />
                      ) : (
                        <span className="ml-auto shrink-0 text-[10px] text-muted-foreground/40">
                          {(record.score * 100).toFixed(0)}%
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {hasWebResults && (
            <>
              <div className="flex items-center gap-2 px-2.5 py-1 bg-muted/30">
                <GlobeIcon className="size-3 shrink-0 text-muted-foreground/50" />
                <span className="text-[10px] text-muted-foreground/60 uppercase tracking-wide">
                  联网搜索结果
                </span>
              </div>
              {info.webResults?.map((result, index) => (
                <div
                  className="px-2.5 py-1.5"
                  key={`web-${result.url}-${index}`}
                >
                  <div className="mb-0 flex items-center gap-1.5">
                    <GlobeIcon className="size-3 shrink-0 text-muted-foreground/70" />
                    <a
                      className="truncate text-xs font-medium text-foreground/70 hover:text-foreground hover:underline transition-colors"
                      href={result.url}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      {result.title || `结果 ${index + 1}`}
                    </a>
                    <span className="ml-auto shrink-0 text-[10px] text-muted-foreground/60">
                      {(result.score * 100).toFixed(0)}%
                    </span>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
