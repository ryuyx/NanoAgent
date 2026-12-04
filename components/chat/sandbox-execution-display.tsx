"use client";

import {
  BracesIcon,
  CheckIcon,
  ChevronRightIcon,
  DownloadIcon,
  FileTextIcon,
  PenIcon,
  TerminalIcon,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Shimmer } from "../ai-elements/shimmer";

export type SandboxOutput = {
  success: boolean;
  output: string;
  error?: string;
  imageUrls?: string[];
};

type Variant = "python" | "shell" | "file" | "write" | "edit";

const variantMeta: Record<
  Variant,
  { label: string; Icon: typeof TerminalIcon }
> = {
  python: { label: "执行 Python", Icon: BracesIcon },
  shell: { label: "Shell 命令", Icon: TerminalIcon },
  file: { label: "读取文件", Icon: FileTextIcon },
  write: { label: "写入文件", Icon: FileTextIcon },
  edit: { label: "编辑文件", Icon: PenIcon },
};

/**
 * Pill + expandable output display for sandbox-backed tools.
 * Mirrors the compact style of WebSearchDisplay.
 */
export function SandboxExecutionDisplay({
  variant,
  snippet,
  description,
  output,
  fileUrl,
  fileLabel = "查看/下载文件",
  isLoading,
  chatId,
  borderClass,
  containerClassName,
}: {
  variant: Variant;
  /** The code/command passed to the tool — shown in the collapsed bar */
  snippet: string;
  /** 简短的操作描述，由 AI 生成，例如"数据分析"、"生成图表" */
  description?: string;
  output?: SandboxOutput;
  fileUrl?: string;
  fileLabel?: string;
  isLoading?: boolean;
  /** Chat session id — used to resolve short image paths like /file.png */
  chatId?: string;
  /** Overrides the default rounded-lg on the collapsed bar for merged timeline */
  borderClass?: string;
  /** Additional classes for the outer container */
  containerClassName?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const { label, Icon } = variantMeta[variant];

  const isPending = isLoading && !output;
  const hasImages = Boolean(output?.imageUrls?.length);
  const hasOutput = Boolean(
    output?.output?.trim() || output?.error?.trim() || hasImages || fileUrl
  );
  const isError = output && !output.success;

  // First line of code/command for the collapsed label
  const firstLine = snippet.split("\n")[0]?.trim() ?? snippet;

  return (
    <div
      className={cn(
        "relative w-full max-w-[min(100%,600px)]",
        containerClassName
      )}
    >
      {/* ── Collapsed bar ── */}
      <button
        className={cn(
          "flex w-full items-center gap-2.5 border border-border/60 bg-muted/40 px-3.5 py-2.5 text-left text-sm transition-colors hover:bg-muted/60",
          borderClass ?? "rounded-lg",
          expanded && (isPending || hasOutput) && "rounded-b-none border-b-0"
        )}
        disabled={!isPending && !hasOutput}
        onClick={() => (isPending || hasOutput) && setExpanded((v) => !v)}
        type="button"
      >
        <Icon
          className={cn(
            "size-3.5 shrink-0",
            isPending
              ? "animate-pulse text-muted-foreground"
              : isError
                ? "text-red-500"
                : "text-muted-foreground"
          )}
        />
        <span className="shrink-0 text-muted-foreground text-xs">{label}</span>
        <span className="mx-0.5 shrink-0 text-border">|</span>
        <span className="min-w-0 flex-1 truncate font-mono text-foreground/70 text-xs">
          {description ?? firstLine}
        </span>

        {/* Right-side status */}
        <span className="ml-auto flex shrink-0 items-center gap-1.5 text-muted-foreground text-xs">
          {isPending ? (
            <span className="flex items-center gap-1 text-muted-foreground/80">
              <Shimmer className="font-medium text-xs" duration={1}>
                {variant === "python"
                  ? "运行中…"
                  : variant === "file"
                    ? "读取中…"
                    : variant === "write"
                      ? "写入中…"
                      : variant === "edit"
                        ? "编辑中…"
                        : "执行中…"}
              </Shimmer>
              <ChevronRightIcon
                className={cn(
                  "size-3.5 transition-transform duration-200",
                  expanded && "rotate-90"
                )}
              />
            </span>
          ) : isError ? (
            <span className="flex items-center gap-1 text-red-500/80">
              <ChevronRightIcon
                className={cn(
                  "size-3.5 transition-transform duration-200 text-red-500/60",
                  expanded && "rotate-90"
                )}
              />
            </span>
          ) : output ? (
            variant === "file" && !hasOutput ? (
              <CheckIcon className="size-3.5 text-muted-foreground" />
            ) : (
              <span className="flex items-center gap-1 text-green-600/80 dark:text-green-500/80">
                <ChevronRightIcon
                  className={cn(
                    "size-3.5 transition-transform duration-200 text-muted-foreground/60",
                    expanded && "rotate-90"
                  )}
                />
              </span>
            )
          ) : null}
        </span>
      </button>

      {/* ── Expanded: show code/command while running, or full output when done ── */}
      {expanded &&
        (() => {
          if (isPending) {
            return (
              <div className="rounded-b-lg border border-t-0 border-border/60 bg-muted/10">
                {snippet.trim() && (
                  <CodeSection label={variantLabel(variant)} text={snippet} />
                )}
              </div>
            );
          }
          if (!hasOutput) return null;
          return (
            <div className="rounded-b-lg border border-t-0 border-border/60 bg-muted/10">
              {snippet.trim() && (
                <CodeSection label={variantLabel(variant)} text={snippet} />
              )}
              {output?.output?.trim() && (
                <OutputSection label="输出" text={output.output} />
              )}
              {output?.imageUrls?.length ? (
                <ImageSection chatId={chatId} imageUrls={output.imageUrls} />
              ) : null}
              {fileUrl ? (
                <FileLinkSection label={fileLabel} url={fileUrl} />
              ) : null}
              {output?.error?.trim() && (
                <OutputSection isError label="错误" text={output.error} />
              )}
            </div>
          );
        })()}
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function variantLabel(variant: Variant): string {
  if (variant === "python") {
    return "代码";
  }
  if (variant === "file" || variant === "write") {
    return "路径";
  }
  if (variant === "edit") {
    return "文件";
  }
  return "命令";
}

function CodeSection({ label, text }: { label: string; text: string }) {
  return (
    <div className="px-3.5 py-2.5">
      <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground/70">
        {label}
      </p>
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md bg-background/60 px-3 py-2 font-mono text-[11px] leading-relaxed text-foreground/80">
        {text.trim()}
      </pre>
    </div>
  );
}

function OutputSection({
  label,
  text,
  isError = false,
}: {
  label: string;
  text: string;
  isError?: boolean;
}) {
  return (
    <div className="px-3.5 py-2.5">
      <p
        className={cn(
          "mb-1 text-[10px] font-medium uppercase tracking-wide",
          isError ? "text-red-500/70" : "text-muted-foreground/70"
        )}
      >
        {label}
      </p>
      <pre
        className={cn(
          "max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md px-3 py-2 font-mono text-[11px] leading-relaxed",
          isError
            ? "bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-400"
            : "bg-background/60 text-foreground/80"
        )}
      >
        {text.trim()}
      </pre>
    </div>
  );
}

function ImageSection({
  imageUrls,
  chatId,
}: {
  imageUrls: string[];
  chatId?: string;
}) {
  function resolveUrl(url: string): string {
    if (chatId && url.startsWith("/") && !url.startsWith("/workspace/")) {
      return `/workspace/${chatId}${url}`;
    }
    return url;
  }
  return (
    <div className="px-3.5 py-2.5">
      <p className="mb-2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground/70">
        图片
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {imageUrls.map((url) => {
          const resolved = resolveUrl(url);
          return (
            <a
              className="overflow-hidden rounded-md border border-border/60 bg-background/80"
              href={resolved}
              key={url}
              rel="noreferrer"
              target="_blank"
            >
              <img
                alt="Sandbox output"
                className="h-auto w-full"
                src={resolved}
              />
            </a>
          );
        })}
      </div>
    </div>
  );
}

function FileLinkSection({ label, url }: { label: string; url: string }) {
  return (
    <div className="px-3.5 py-2.5">
      <a
        className="inline-flex items-center gap-2 rounded-md border border-border/60 bg-background/70 px-3 py-2 text-xs text-foreground/80 transition-colors hover:bg-background hover:text-foreground"
        href={url}
        rel="noreferrer"
        target="_blank"
      >
        <DownloadIcon className="size-3.5" />
        <span>{label}</span>
      </a>
    </div>
  );
}
