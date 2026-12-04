"use client";

import { CodeIcon, EyeIcon, Share2Icon, XIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useWindowSize } from "usehooks-ts";
import { useDataStream } from "@/components/chat/data-stream-provider";
import { RagPreviewPanel } from "@/components/chat/rag-preview-panel";
import {
  isSourceViewable,
  WorkspaceFileExplorer,
} from "@/components/chat/workspace-file-explorer";
import { useResizeHandle } from "@/hooks/use-resize-handle";
import { cn } from "@/lib/utils";

export function CaseDetailShell({
  children,
  workspaceId,
}: {
  children: React.ReactNode;
  /** Case-owned workspace container id (e.g. `__case_5`), if it has one */
  workspaceId?: string;
}) {
  const _pathname = usePathname();
  const {
    ragPreview,
    setRagPreview,
    activeSidePanel,
    setActiveSidePanel,
    workspaceSelectedFile,
    setWorkspaceSelectedFile,
  } = useDataStream();
  const [workspaceViewMode, setWorkspaceViewMode] = useState<
    "source" | "rendered"
  >("rendered");
  const { width: windowWidth } = useWindowSize();
  const isMobile = windowWidth ? windowWidth < 768 : false;
  const {
    width: leftPanelWidth,
    containerRef,
    ResizeHandle,
  } = useResizeHandle(10);

  useEffect(() => {
    setRagPreview(null);
  }, [setRagPreview]);

  // RAG preview takes priority over the workspace panel — reset workspace if
  // a RAG file preview is requested.
  useEffect(() => {
    if (ragPreview) {
      setActiveSidePanel(null);
    }
  }, [ragPreview, setActiveSidePanel]);

  // Only meaningful when the case owns a workspace; otherwise the button does
  // nothing.
  const showWorkspace = activeSidePanel === "workspace" && !!workspaceId;
  const showRag = !!ragPreview && !showWorkspace;

  const activePanel = showWorkspace || showRag;

  return (
    <div
      className="flex h-dvh min-w-0 flex-row overflow-hidden"
      ref={containerRef}
    >
      <div
        className={cn(
          "min-w-0 overflow-y-auto bg-background transition-[width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
          activePanel ? "" : "w-full"
        )}
        style={activePanel ? { width: leftPanelWidth ?? "40%" } : undefined}
      >
        {children}
      </div>

      {showWorkspace && !isMobile && <ResizeHandle />}

      {showWorkspace && workspaceId && (
        <div className="flex h-dvh min-w-0 flex-1 shrink-0 flex-col overflow-hidden border-l border-border/50 bg-sidebar">
          <div className="flex h-[calc(3.5rem+1px)] shrink-0 items-center justify-between border-b border-border/50 px-3">
            <div className="flex items-center gap-0.5">
              {(!workspaceSelectedFile ||
                isSourceViewable(workspaceSelectedFile)) && (
                <>
                  <button
                    className={cn(
                      "flex items-center rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                      workspaceViewMode === "source"
                        ? "bg-muted text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                    onClick={() => setWorkspaceViewMode("source")}
                    type="button"
                  >
                    <CodeIcon className="size-3.5" />
                    <span className="ml-1.5">源码</span>
                  </button>
                  <button
                    className={cn(
                      "flex items-center rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                      workspaceViewMode === "rendered"
                        ? "bg-muted text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                    onClick={() => setWorkspaceViewMode("rendered")}
                    type="button"
                  >
                    <EyeIcon className="size-3.5" />
                    <span className="ml-1.5">预览</span>
                  </button>
                </>
              )}
            </div>
            <div className="flex items-center">
              <button
                className="shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30"
                disabled={!workspaceSelectedFile}
                onClick={() => {
                  if (!workspaceSelectedFile || !workspaceId) {
                    return;
                  }
                  const shareUrl = `${window.location.origin}/workspace/${encodeURIComponent(workspaceId)}/${workspaceSelectedFile.split("/").map(encodeURIComponent).join("/")}`;
                  const textarea = document.createElement("textarea");
                  textarea.value = shareUrl;
                  textarea.style.position = "fixed";
                  textarea.style.opacity = "0";
                  document.body.appendChild(textarea);
                  textarea.select();
                  document.execCommand("copy");
                  document.body.removeChild(textarea);
                  toast.success("分享链接已复制");
                }}
                title="分享文件"
                type="button"
              >
                <Share2Icon className="size-4" />
              </button>
              <div className="mx-1 h-5 w-px bg-border/60" />
              <button
                className="shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                onClick={() => setActiveSidePanel(null)}
                title="关闭工作空间"
                type="button"
              >
                <XIcon className="size-4" />
              </button>
            </div>
          </div>
          <div className="relative flex-1 overflow-hidden bg-background">
            <WorkspaceFileExplorer
              chatId={workspaceId}
              onClose={() => setActiveSidePanel(null)}
              onFileSelect={setWorkspaceSelectedFile}
              onViewModeChange={setWorkspaceViewMode}
              selectedFile={workspaceSelectedFile}
              viewMode={workspaceViewMode}
            />
          </div>
        </div>
      )}

      {showRag && <ResizeHandle />}

      {showRag && (
        <RagPreviewPanel
          isMobile={isMobile}
          onClose={() => setRagPreview(null)}
          preview={ragPreview}
        />
      )}
    </div>
  );
}
