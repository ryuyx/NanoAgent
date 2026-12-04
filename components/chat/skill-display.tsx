"use client";

import { BookOpenIcon, CheckIcon, XCircleIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Shimmer } from "../ai-elements/shimmer";

export type SkillOutput = {
  success: boolean;
  name: string;
  label?: string;
  skillContent?: string;
  baseDir?: string;
  fileCount?: number;
  sampledCount?: number;
  message?: string;
};

export function SkillDisplay({
  name,
  output,
  isLoading,
}: {
  name: string;
  output?: SkillOutput;
  isLoading?: boolean;
}) {
  const isPending = isLoading && !output;
  const hasError = output && !output.success;
  const label = output?.label ?? name;

  return (
    <div className="w-full max-w-[min(100%,600px)]">
      <div
        className={cn(
          "flex w-full items-center gap-2.5 rounded-lg border border-border/60 bg-muted/40 px-3.5 py-2.5 text-left text-sm",
          hasError && "border-red-200 bg-red-50/50 dark:bg-red-950/20"
        )}
      >
        <BookOpenIcon
          className={cn(
            "size-3.5 shrink-0",
            isPending
              ? "animate-pulse text-muted-foreground"
              : hasError
                ? "text-red-500"
                : "text-muted-foreground"
          )}
        />
        <span className="shrink-0 text-muted-foreground text-xs">加载技能</span>
        <span className="mx-0.5 shrink-0 text-border">|</span>
        <span className="min-w-0 flex-1 truncate text-foreground/80 text-xs">
          {label}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1.5 text-muted-foreground text-xs">
          {isPending ? (
            <span className="flex items-center gap-1 text-muted-foreground/80">
              <Shimmer className="font-medium text-xs" duration={1}>
                加载中…
              </Shimmer>
            </span>
          ) : hasError ? (
            <span className="flex items-center gap-1 text-red-500/80">
              <XCircleIcon className="size-3" />
              <span>失败</span>
            </span>
          ) : (
            <CheckIcon className="size-3.5 text-muted-foreground" />
          )}
        </span>
      </div>

      {hasError && output?.message && (
        <div className="mt-1 px-1 text-[11px] text-red-500/80">
          {output.message}
        </div>
      )}
    </div>
  );
}
