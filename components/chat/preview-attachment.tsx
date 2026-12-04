"use client";

import { FileSpreadsheet, FileText, Image as ImageIcon } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import useSWR from "swr";
import type { Attachment } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Spinner } from "../ui/spinner";
import { ExcelPreview } from "./excel-preview";
import { CrossSmallIcon } from "./icons";

const isImageFile = (contentType?: string, name?: string) => {
  if (contentType?.startsWith("image/")) {
    return true;
  }
  const lowerName = name?.toLowerCase() ?? "";
  return (
    lowerName.endsWith(".png") ||
    lowerName.endsWith(".jpg") ||
    lowerName.endsWith(".jpeg") ||
    lowerName.endsWith(".gif") ||
    lowerName.endsWith(".webp") ||
    lowerName.endsWith(".svg")
  );
};

const isExcelFile = (contentType?: string, name?: string) => {
  if (
    contentType ===
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    contentType === "application/vnd.ms-excel" ||
    contentType === "text/csv" ||
    contentType === "application/csv"
  ) {
    return true;
  }
  const lowerName = name?.toLowerCase() ?? "";
  return (
    lowerName.endsWith(".xlsx") ||
    lowerName.endsWith(".xls") ||
    lowerName.endsWith(".csv")
  );
};

const isPdfFile = (contentType?: string, name?: string) => {
  if (contentType === "application/pdf") {
    return true;
  }
  return name?.toLowerCase().endsWith(".pdf") ?? false;
};

const isHtmlFile = (contentType?: string, name?: string) => {
  if (contentType === "text/html") {
    return true;
  }
  const lowerName = name?.toLowerCase() ?? "";
  return lowerName.endsWith(".html") || lowerName.endsWith(".htm");
};

function getFileIcon(contentType?: string, name?: string) {
  // 默认返回文件图标，不要返回null
  if (!contentType) {
    // 根据文件名后缀判断
    if (name) {
      const lowerName = name.toLowerCase();
      if (lowerName.endsWith(".xlsx") || lowerName.endsWith(".xls")) {
        return <FileSpreadsheet className="size-5 text-green-600" />;
      }
      if (lowerName.endsWith(".csv")) {
        return <FileText className="size-5 text-blue-600" />;
      }
      if (
        lowerName.endsWith(".png") ||
        lowerName.endsWith(".jpg") ||
        lowerName.endsWith(".jpeg") ||
        lowerName.endsWith(".gif")
      ) {
        return <ImageIcon className="size-5 text-purple-600" />;
      }
      if (lowerName.endsWith(".pdf")) {
        return <FileText className="size-5 text-red-600" />;
      }
      if (lowerName.endsWith(".doc") || lowerName.endsWith(".docx")) {
        return <FileText className="size-5 text-blue-800" />;
      }
    }
    return <FileText className="size-5 text-gray-600" />;
  }
  if (
    contentType ===
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    contentType === "application/vnd.ms-excel"
  ) {
    return <FileSpreadsheet className="size-5 text-green-600" />;
  }
  if (contentType === "text/csv" || contentType === "application/csv") {
    return <FileText className="size-5 text-blue-600" />;
  }
  if (contentType.startsWith("image/")) {
    return <ImageIcon className="size-5 text-purple-600" />;
  }
  if (contentType === "application/pdf") {
    return <FileText className="size-5 text-red-600" />;
  }
  // 默认返回通用文件图标
  return <FileText className="size-5 text-gray-600" />;
}

function getFileLabel(contentType?: string, name?: string): string {
  if (!contentType) {
    return "File";
  }
  if (
    contentType ===
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    contentType === "application/vnd.ms-excel"
  ) {
    return "XLSX";
  }
  if (contentType === "text/csv" || contentType === "application/csv") {
    return "CSV";
  }
  const ext = name?.split(".").pop()?.toUpperCase();
  return ext ?? "File";
}

export const PreviewAttachment = ({
  attachment,
  isUploading = false,
  onRemove,
  onPreview,
}: {
  attachment: Attachment;
  isUploading?: boolean;
  onRemove?: () => void;
  /** 自定义预览行为。若提供，点击附件时调用它（例如打开 workspace 定位文件）。 */
  onPreview?: () => void;
}) => {
  const { name, url, contentType } = attachment;
  const displayName = name?.split("/").pop() ?? name;
  const [open, setOpen] = useState(false);

  const handleClick = () => {
    if (isUploading) {
      return;
    }
    if (onPreview) {
      onPreview();
      return;
    }
    setOpen(true);
  };

  const isImage = isImageFile(contentType, name);

  const content = (
    <button
      aria-label={`预览 ${displayName}`}
      className={cn(
        "group relative shrink-0 border border-border/40 bg-muted text-left",
        isImage
          ? "h-20 w-20 cursor-pointer overflow-hidden rounded-lg transition-transform hover:scale-[1.02]"
          : "flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-accent/50"
      )}
      data-testid="input-attachment-preview"
      onClick={handleClick}
      type="button"
    >
      {isImage ? (
        <Image
          alt={displayName ?? "attachment"}
          className="size-full object-cover"
          height={80}
          src={url}
          unoptimized
          width={80}
        />
      ) : (
        <>
          <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-background">
            {getFileIcon(contentType, name)}
          </div>
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-medium text-foreground">
              {displayName}
            </span>
            <span className="text-xs text-muted-foreground">
              {getFileLabel(contentType, name)}
            </span>
          </div>
        </>
      )}
      {isUploading && (
        <div
          className={cn(
            "absolute inset-0 flex items-center justify-center",
            isImage && "rounded-lg bg-black/50 backdrop-blur-sm"
          )}
        >
          <Spinner className="size-5" />
        </div>
      )}
    </button>
  );

  if (onRemove && !isUploading) {
    const removeButton = (
      <button
        className={cn(
          "absolute z-10 flex size-5 items-center justify-center rounded-full bg-black/60 text-white opacity-0 backdrop-blur-sm transition-opacity hover:bg-black/80 group-hover:opacity-100",
          isImage ? "top-1 right-1 size-5" : "right-10 top-1/2 -translate-y-1/2"
        )}
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        type="button"
      >
        <CrossSmallIcon size={isImage ? 10 : 12} />
      </button>
    );

    return (
      <>
        <div className="relative shrink-0">
          {content}
          {removeButton}
        </div>
        <AttachmentPreviewDialog
          attachment={attachment}
          displayName={displayName}
          onOpenChange={setOpen}
          open={open}
        />
      </>
    );
  }

  return (
    <>
      {content}
      <AttachmentPreviewDialog
        attachment={attachment}
        displayName={displayName}
        onOpenChange={setOpen}
        open={open}
      />
    </>
  );
};

function AttachmentPreviewDialog({
  attachment,
  displayName,
  open,
  onOpenChange,
}: {
  attachment: Attachment;
  displayName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { name, url, contentType } = attachment;
  const isImage = isImageFile(contentType, name);
  const isExcel = isExcelFile(contentType, name);
  const isPdf = isPdfFile(contentType, name);
  const isHtml = isHtmlFile(contentType, name);
  const isText = !isImage && !isExcel && !isPdf && !isHtml;

  const shouldFetch = open && isText;
  const { data: content, isLoading } = useSWR<string>(
    shouldFetch ? url : null,
    (u: string) => fetch(u).then((r) => (r.ok ? r.text() : "读取失败"))
  );

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="max-w-[min(90vw,56rem)] sm:max-w-[min(90vw,56rem)]">
        <DialogHeader>
          <DialogTitle>{displayName}</DialogTitle>
          <DialogDescription className="sr-only">
            {displayName} 预览
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[80vh] min-h-[400px] overflow-hidden rounded-xl border border-border/40 bg-muted">
          {isImage && (
            <div className="relative flex size-full items-center justify-center bg-muted/20 p-4">
              <Image
                alt={displayName}
                className="max-h-[80vh] max-w-full object-contain"
                height={1000}
                src={url}
                unoptimized
                width={1000}
              />
            </div>
          )}
          {isExcel && (
            <div className="h-[72vh]">
              <ExcelPreview fileName={displayName} url={url} />
            </div>
          )}
          {isPdf && (
            <iframe
              className="h-[80vh] w-full border-0"
              src={url}
              title={displayName}
            />
          )}
          {isHtml && (
            <iframe
              className="h-[80vh] w-full border-0"
              sandbox="allow-scripts allow-modals allow-popups allow-forms"
              src={url}
              title={displayName}
            />
          )}
          {isText && (
            <div className="h-[72vh] overflow-auto">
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
        </div>
      </DialogContent>
    </Dialog>
  );
}
