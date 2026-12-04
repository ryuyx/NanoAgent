"use client";

import {
  ChevronRightIcon,
  ExternalLinkIcon,
  GlobeIcon,
  SearchIcon,
  XCircleIcon,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Shimmer } from "../ai-elements/shimmer";

export type WebSearchResult = {
  title: string;
  url: string;
  content: string;
};

export type WebSearchOutput = {
  success: boolean;
  results: WebSearchResult[];
  summary: string;
  error: string | null;
};

function getFavicon(url: string): string {
  try {
    const { hostname } = new URL(url);
    return `https://icons.duckduckgo.com/ip3/${hostname}.ico`;
  } catch {
    return "";
  }
}

function getFaviconFallback(url: string): string {
  try {
    const { origin } = new URL(url);
    return `${origin}/favicon.ico`;
  } catch {
    return "";
  }
}

export function WebSearchDisplay({
  query,
  output,
  isLoading,
  animate = true,
}: {
  query: string;
  output?: WebSearchOutput;
  isLoading?: boolean;
  animate?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);

  const resultCount = output?.results?.length ?? 0;
  const hasError = !output?.success && output?.error;
  const isPending = isLoading && !output;

  return (
    <div className="w-full max-w-[min(100%,600px)]">
      <button
        className={cn(
          "flex w-full items-center gap-2.5 rounded-lg border border-border/60 bg-muted/40 px-3.5 py-2.5 text-left text-sm transition-colors hover:bg-muted/60",
          expanded && resultCount > 0 && "rounded-b-none border-b-0"
        )}
        onClick={() => resultCount > 0 && setExpanded((v) => !v)}
        type="button"
      >
        <GlobeIcon
          className={cn(
            "size-3.5 shrink-0",
            isPending
              ? "animate-pulse text-muted-foreground"
              : hasError
                ? "text-red-500"
                : "text-muted-foreground"
          )}
        />
        <span className="shrink-0 text-muted-foreground text-xs">联网搜索</span>
        <span className="mx-0.5 shrink-0 text-border">|</span>
        <span className="min-w-0 flex-1 truncate text-foreground/80 text-xs">
          {query}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1.5 text-muted-foreground text-xs">
          {isPending ? (
            <span className="flex items-center gap-1 text-muted-foreground/80">
              <SearchIcon className="size-3 animate-pulse" />
              <Shimmer className="font-medium text-xs" duration={1}>
                搜索中…
              </Shimmer>
            </span>
          ) : hasError ? (
            <span className="flex items-center gap-1 text-red-500/80">
              <XCircleIcon className="size-3" />
              <span>失败</span>
            </span>
          ) : (
            resultCount > 0 && (
              <>
                <span>{resultCount} 条结果</span>
                <ChevronRightIcon
                  className={cn(
                    "size-3.5 transition-transform duration-200",
                    expanded && "rotate-90"
                  )}
                />
              </>
            )
          )}
        </span>
      </button>

      {expanded && resultCount > 0 && (
        <div className="rounded-b-xl border border-t-0 border-border/60 bg-muted/20 divide-y divide-border/40">
          {output?.results.map((result, index) => {
            const favicon = getFavicon(result.url);
            const faviconFallback = getFaviconFallback(result.url);
            return (
              <div className="px-2.5 py-2" key={`web-${result.url}-${index}`}>
                <div className="flex items-start gap-2">
                  {favicon && (
                    <img
                      alt=""
                      className="mt-0.5 size-3.5 shrink-0 rounded-sm object-contain"
                      onError={(e) => {
                        const img = e.target as HTMLImageElement;
                        if (img.src !== faviconFallback && faviconFallback) {
                          img.src = faviconFallback;
                        } else {
                          img.style.display = "none";
                        }
                      }}
                      src={favicon}
                    />
                  )}
                  {!favicon && (
                    <GlobeIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/50" />
                  )}
                  <div className="min-w-0 flex-1">
                    <a
                      className="flex items-center gap-1 truncate text-xs font-medium text-foreground/80 hover:text-foreground hover:underline transition-colors"
                      href={result.url}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      <span className="truncate">
                        {result.title || `结果 ${index + 1}`}
                      </span>
                      <ExternalLinkIcon className="size-2.5 shrink-0 text-muted-foreground/50" />
                    </a>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground/70">
                      {result.content}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
