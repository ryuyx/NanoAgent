"use client";

import {
  ChevronRightIcon,
  CodeIcon,
  DownloadIcon,
  FileCode2Icon,
  FileSpreadsheet,
  FileText,
  FolderIcon,
  FolderOpenIcon,
  Image as ImageIcon,
  Trash2Icon,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import useSWR from "swr";
import { useResizeHandle } from "@/hooks/use-resize-handle";
import { cn } from "@/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ExcelPreview } from "./excel-preview";
import { publishedCaseUrl } from "./published-files";

const fetcher = (url: string) => fetch(url).then((res) => res.json());

function getFileIcon(name: string, isDir: boolean) {
  if (isDir) {
    return <FolderIcon className="size-4 shrink-0 text-muted-foreground" />;
  }
  const lowerName = name.toLowerCase();
  if (lowerName.endsWith(".xlsx") || lowerName.endsWith(".xls")) {
    return (
      <FileSpreadsheet className="size-4 shrink-0 text-muted-foreground" />
    );
  }
  if (lowerName.endsWith(".csv") || lowerName.endsWith(".tsv")) {
    return <FileText className="size-4 shrink-0 text-muted-foreground" />;
  }
  if (
    lowerName.endsWith(".png") ||
    lowerName.endsWith(".jpg") ||
    lowerName.endsWith(".jpeg") ||
    lowerName.endsWith(".gif") ||
    lowerName.endsWith(".svg") ||
    lowerName.endsWith(".webp") ||
    lowerName.endsWith(".bmp")
  ) {
    return <ImageIcon className="size-4 shrink-0 text-muted-foreground" />;
  }
  if (lowerName.endsWith(".pdf")) {
    return <FileText className="size-4 shrink-0 text-muted-foreground" />;
  }
  if (lowerName.endsWith(".html") || lowerName.endsWith(".htm")) {
    return <FileCode2Icon className="size-4 shrink-0 text-muted-foreground" />;
  }
  if (lowerName.endsWith(".md") || lowerName.endsWith(".markdown")) {
    return <FileText className="size-4 shrink-0 text-muted-foreground" />;
  }
  if (
    lowerName.endsWith(".py") ||
    lowerName.endsWith(".js") ||
    lowerName.endsWith(".ts") ||
    lowerName.endsWith(".tsx") ||
    lowerName.endsWith(".jsx") ||
    lowerName.endsWith(".json")
  ) {
    return <CodeIcon className="size-4 shrink-0 text-muted-foreground" />;
  }
  return <FileText className="size-4 shrink-0 text-muted-foreground" />;
}

function isPreviewable(name: string): boolean {
  const lowerName = name.toLowerCase();
  return (
    lowerName.endsWith(".html") ||
    lowerName.endsWith(".htm") ||
    lowerName.endsWith(".png") ||
    lowerName.endsWith(".jpg") ||
    lowerName.endsWith(".jpeg") ||
    lowerName.endsWith(".gif") ||
    lowerName.endsWith(".svg") ||
    lowerName.endsWith(".webp") ||
    lowerName.endsWith(".bmp") ||
    lowerName.endsWith(".md") ||
    lowerName.endsWith(".markdown") ||
    lowerName.endsWith(".xlsx") ||
    lowerName.endsWith(".xls") ||
    lowerName.endsWith(".csv") ||
    lowerName.endsWith(".pdf")
  );
}

function isExcelPreviewable(name: string): boolean {
  const lowerName = name.toLowerCase();
  return (
    lowerName.endsWith(".xlsx") ||
    lowerName.endsWith(".xls") ||
    lowerName.endsWith(".csv")
  );
}

function isPdfPreviewable(name: string): boolean {
  return name.toLowerCase().endsWith(".pdf");
}

/**
 * Whether the file has a meaningful text "source" view.
 * Binary formats (PDF/Office/images) don't — their raw bytes render as garbage.
 */
export function isSourceViewable(name: string): boolean {
  const lowerName = name.toLowerCase();
  const binaryExtensions = [
    ".png",
    ".jpg",
    ".jpeg",
    ".gif",
    ".webp",
    ".bmp",
    ".ico",
    ".pdf",
    ".xlsx",
    ".xls",
    ".doc",
    ".docx",
    ".ppt",
    ".pptx",
  ];
  return !binaryExtensions.some((ext) => lowerName.endsWith(ext));
}

function isImagePreviewable(name: string): boolean {
  const lowerName = name.toLowerCase();
  return (
    lowerName.endsWith(".png") ||
    lowerName.endsWith(".jpg") ||
    lowerName.endsWith(".jpeg") ||
    lowerName.endsWith(".gif") ||
    lowerName.endsWith(".svg") ||
    lowerName.endsWith(".webp") ||
    lowerName.endsWith(".bmp")
  );
}

// ---------- Tree types ----------

type FileNode = {
  name: string;
  type: "file";
  path: string;
};

type DirNode = {
  name: string;
  type: "directory";
  path: string;
  children: TreeNode[];
};

type TreeNode = FileNode | DirNode;

// ---------- Props ----------

type WorkspaceFileExplorerProps = {
  chatId: string;
  onClose: () => void;
  viewMode: "source" | "rendered";
  onViewModeChange: (mode: "source" | "rendered") => void;
  onFileSelect?: (fileName: string | null) => void;
  /** Controlled selected file path (relative to chat workspace root). */
  selectedFile?: string | null;
};

// ---------- Tree item component ----------

function TreeItem({
  node,
  depth,
  selectedPath,
  onSelect,
  expandedPaths,
  onToggleExpand,
  onDelete,
  chatId,
}: {
  node: TreeNode;
  depth: number;
  selectedPath: string | null;
  onSelect: (path: string) => void;
  expandedPaths: Set<string>;
  onToggleExpand: (path: string) => void;
  onDelete: (path: string) => void;
  chatId: string;
}) {
  if (node.type === "directory") {
    const isExpanded = expandedPaths.has(node.path);
    return (
      <div>
        <button
          className={cn(
            "flex h-8 w-full items-center gap-1.5 rounded-md px-2 text-left text-sm transition-colors hover:bg-muted/60"
          )}
          onClick={() => onToggleExpand(node.path)}
          style={{ paddingLeft: `${depth * 16 + 8}px` }}
          type="button"
        >
          <ChevronRightIcon
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform",
              isExpanded && "rotate-90"
            )}
          />
          {isExpanded ? (
            <FolderOpenIcon className="size-4 shrink-0 text-muted-foreground" />
          ) : (
            <FolderIcon className="size-4 shrink-0 text-muted-foreground" />
          )}
          <span className="min-w-0 flex-1 truncate font-medium">
            {node.name}
          </span>
        </button>
        {isExpanded &&
          node.children.map((child) => (
            <TreeItem
              chatId={chatId}
              depth={depth + 1}
              expandedPaths={expandedPaths}
              key={child.path}
              node={child}
              onSelect={onSelect}
              onDelete={onDelete}
              onToggleExpand={onToggleExpand}
              selectedPath={selectedPath}
            />
          ))}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "group flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm transition-colors hover:bg-muted/60",
        selectedPath === node.path && "bg-muted font-semibold"
      )}
      onClick={() => onSelect(node.path)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) {
          return;
        }
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(node.path);
        }
      }}
      role="button"
      style={{ paddingLeft: `${depth * 16 + 16}px` }}
      tabIndex={0}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2 text-left">
        {getFileIcon(node.name, false)}
        <Tooltip>
          <TooltipTrigger asChild className="min-w-0 flex-1 truncate">
            <span className="min-w-0 flex-1 truncate">{node.name}</span>
          </TooltipTrigger>
          <TooltipContent sideOffset={8}>
            {node.name}
          </TooltipContent>
        </Tooltip>
      </span>
      <span className="flex shrink-0 items-center gap-0.5">
        <a
          className="hidden h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground group-hover:flex"
          download={node.name}
          href={`/workspace/${encodeURIComponent(chatId)}/${encodeURIComponent(node.path)}`}
          onClick={(e) => e.stopPropagation()}
          title={`下载 ${node.name}`}
        >
          <DownloadIcon className="size-3.5" />
        </a>
        <button
          aria-label={`删除 ${node.name}`}
          className="hidden h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-destructive group-hover:flex"
          onClick={(event) => {
            event.stopPropagation();
            onDelete(node.path);
          }}
          title={`删除 ${node.name}`}
          type="button"
        >
          <Trash2Icon className="size-3.5" />
        </button>
      </span>
    </div>
  );
}

// ---------- Main component ----------

export function WorkspaceFileExplorer({
  chatId,
  onClose: _onClose,
  viewMode,
  onViewModeChange,
  onFileSelect,
  selectedFile,
}: WorkspaceFileExplorerProps) {
  const { data, error, isLoading, mutate } = useSWR<{ tree: TreeNode[] }>(
    chatId ? `/api/workspace/files?chatId=${encodeURIComponent(chatId)}` : null,
    fetcher,
    { errorRetryInterval: 3000, refreshInterval: 3000 }
  );

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(
    () => new Set()
  );
  const { width: listWidth, containerRef, ResizeHandle } = useResizeHandle(10);
  const actualListWidth = listWidth ?? 240;

  const tree = data?.tree ?? [];

  const handleSelectFile = useCallback(
    (path: string) => {
      // If this workspace file has a published static copy, open it directly
      // in a new browser tab instead of selecting/previewing it in the panel.
      const publishedUrl = publishedCaseUrl(path.split("/").pop() ?? "");
      if (publishedUrl) {
        window.open(publishedUrl, "_blank", "noopener,noreferrer");
        return;
      }

      setSelectedPath(path);
      onFileSelect?.(path);
      // Binary files have no meaningful source view — always show rendered.
      // Previewable text files (html/md) also prefer rendered.
      if (!isSourceViewable(path) || isPreviewable(path)) {
        onViewModeChange("rendered");
      }
    },
    [onViewModeChange, onFileSelect]
  );

  // Sync external selectedFile (e.g. opened from a markdown link) into the
  // internal selectedPath, and auto-expand every ancestor directory so the
  // file is visible and highlighted in the tree.
  useEffect(() => {
    if (!selectedFile) return;
    setSelectedPath(selectedFile);
    if (!isSourceViewable(selectedFile) || isPreviewable(selectedFile)) {
      onViewModeChange("rendered");
    }
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      const segments = selectedFile.split("/").filter(Boolean);
      // Every ancestor path (all segments except the final filename).
      for (let i = 1; i < segments.length; i += 1) {
        next.add(segments.slice(0, i).join("/"));
      }
      return next;
    });
  }, [selectedFile, onViewModeChange]);

  const handleToggleExpand = useCallback((path: string) => {
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  }, []);

  const handleDeleteFile = useCallback(
    async (filePath: string) => {
      if (!window.confirm(`删除文件「${filePath}」？`)) return;

      const response = await fetch("/api/workspace/file", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatId, file: filePath }),
      });
      if (!response.ok) return;

      if (selectedPath === filePath) {
        setSelectedPath(null);
        onFileSelect?.(null);
      }
      await mutate();
    },
    [chatId, mutate, onFileSelect, selectedPath]
  );

  const flattenCount = useCallback((nodes: TreeNode[]): number => {
    let count = 0;
    for (const node of nodes) {
      count++;
      if (node.type === "directory") {
        count += flattenCount(node.children);
      }
    }
    return count;
  }, []);

  const totalNodes = flattenCount(tree);

  return (
    <div className="flex h-full flex-row" ref={containerRef}>
      <div
        className="flex shrink-0 flex-col border-r border-border/50"
        style={{ width: actualListWidth }}
      >
        <div className="flex-1 overflow-y-auto py-1">
          {isLoading && (
            <div className="flex items-center justify-center py-12">
              <div className="text-sm text-muted-foreground">加载中…</div>
            </div>
          )}
          {error && !isLoading && (
            <div className="flex items-center justify-center py-12">
              <div className="text-sm text-red-500">加载失败</div>
            </div>
          )}
          {!isLoading && !error && totalNodes === 0 && (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-muted-foreground">
              <FolderOpenIcon className="size-8 opacity-30" />
              <span className="text-sm">暂无文件</span>
            </div>
          )}
          {tree.map((node) => (
            <TreeItem
              chatId={chatId}
              depth={0}
              expandedPaths={expandedPaths}
              key={node.path}
              node={node}
              onSelect={handleSelectFile}
              onDelete={handleDeleteFile}
              onToggleExpand={handleToggleExpand}
              selectedPath={selectedPath}
            />
          ))}
        </div>
      </div>

      <ResizeHandle showDots={false} />

      <div className="flex min-w-0 flex-1 flex-col">
        {selectedPath ? (
          <FilePreview
            chatId={chatId}
            fileName={selectedPath}
            viewMode={viewMode}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
            选择文件以预览
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- File preview ----------

type FilePreviewProps = {
  chatId: string;
  fileName: string;
  viewMode: "source" | "rendered";
};

function FilePreview({ chatId, fileName, viewMode }: FilePreviewProps) {
  const previewable = isPreviewable(fileName);
  const isImage = isImagePreviewable(fileName);
  const isExcel = isExcelPreviewable(fileName);
  const isPdf = isPdfPreviewable(fileName);
  const canViewSource = isSourceViewable(fileName);
  // Binary files have no meaningful source view — always render.
  const effectiveViewMode =
    viewMode === "source" && !canViewSource ? "rendered" : viewMode;
  const contentUrl = `/api/workspace/content?chatId=${encodeURIComponent(chatId)}&file=${encodeURIComponent(fileName)}`;
  const previewUrl = `/workspace/${encodeURIComponent(chatId)}/${fileName.split("/").map(encodeURIComponent).join("/")}`;

  // Only fetch text content when we'll actually show text: source view, or
  // rendered fallback for text files without a rich preview (code, etc.).
  const shouldFetchContent =
    effectiveViewMode === "source" ||
    (effectiveViewMode === "rendered" && !previewable && canViewSource);
  const { data: content, isLoading } = useSWR<string>(
    shouldFetchContent ? contentUrl : null,
    (url: string) => fetch(url).then((r) => (r.ok ? r.text() : "读取失败")),
    { errorRetryInterval: 5000, refreshInterval: 3000 }
  );

  return (
    <div className="flex h-full flex-col">
      <div className="relative flex-1 overflow-hidden">
        {effectiveViewMode === "source" && (
          <div className="h-full max-w-full overflow-auto">
            {isLoading ? (
              <div className="flex items-center justify-center py-12">
                <div className="text-sm text-muted-foreground">加载中…</div>
              </div>
            ) : (
              <pre className="p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words select-text text-foreground/85">
                {content ?? ""}
              </pre>
            )}
          </div>
        )}
        {effectiveViewMode === "rendered" && isImage && (
          <div className="flex size-full items-center justify-center bg-muted/20 p-4">
            <img
              alt={fileName}
              className="max-h-full max-w-full object-contain"
              src={previewUrl}
            />
          </div>
        )}
        {effectiveViewMode === "rendered" && isExcel && (
          <ExcelPreview fileName={fileName} url={previewUrl} />
        )}
        {effectiveViewMode === "rendered" && isPdf && (
          <iframe
            className="size-full border-0"
            src={previewUrl}
            title={fileName}
          />
        )}
        {effectiveViewMode === "rendered" &&
          previewable &&
          !isImage &&
          !isExcel &&
          !isPdf && (
            <iframe
              className="size-full border-0"
              sandbox="allow-same-origin allow-scripts"
              src={previewUrl}
              title={fileName}
            />
          )}
        {effectiveViewMode === "rendered" && !previewable && canViewSource && (
          <div className="h-full max-w-full overflow-auto">
            {isLoading ? (
              <div className="flex items-center justify-center py-12">
                <div className="text-sm text-muted-foreground">加载中…</div>
              </div>
            ) : (
              <pre className="p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words select-text text-foreground/85">
                {content ?? ""}
              </pre>
            )}
          </div>
        )}
        {effectiveViewMode === "rendered" && !previewable && !canViewSource && (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-muted-foreground">
            <FileText className="size-10 opacity-30" />
            <div className="text-sm">此文件类型暂不支持预览</div>
            <a
              className="inline-flex items-center gap-1.5 rounded-md border border-border/50 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              download={fileName.split("/").pop()}
              href={previewUrl}
            >
              <DownloadIcon className="size-3.5" />
              下载文件
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
