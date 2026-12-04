"use client";

import { XIcon } from "lucide-react";
import type { RagPreview } from "@/components/chat/data-stream-provider";
import { cn } from "@/lib/utils";

export function RagPreviewPanel({
  isMobile,
  preview,
  onClose,
}: {
  isMobile: boolean;
  preview: RagPreview;
  onClose: () => void;
}) {
  const previewBase = process.env.NEXT_PUBLIC_RAG_PREVIEW_URL ?? "";

  return (
    <div
      className={cn(
        "flex h-dvh flex-col overflow-hidden bg-sidebar",
        isMobile
          ? "fixed inset-0 z-50"
          : "min-w-0 flex-1 shrink-0 border-l border-border/50 transition-[width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
      )}
    >
      <div className="flex h-[calc(3.5rem+1px)] shrink-0 items-center justify-between border-b border-border/50 px-4">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="truncate text-sm font-semibold leading-tight tracking-tight">
            {preview.title}
          </div>
        </div>
        <button
          className="ml-2 shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          onClick={onClose}
          title="关闭预览"
          type="button"
        >
          <XIcon className="size-4" />
        </button>
      </div>
      <div className="relative flex-1 overflow-hidden bg-background">
        {previewBase ? (
          <iframe
            className="size-full"
            sandbox="allow-same-origin allow-scripts allow-popups allow-forms"
            src={`${previewBase}?fileId=${preview.fileId}`}
            title={preview.title}
          />
        ) : (
          <div className="p-4 text-sm text-muted-foreground">
            未配置在线预览
          </div>
        )}
      </div>
    </div>
  );
}
