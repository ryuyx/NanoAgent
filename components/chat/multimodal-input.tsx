"use client";

import type { UseChatHelpers } from "@ai-sdk/react";
import type { UIMessage } from "ai";
import equal from "fast-deep-equal";
import {
  ArrowUpIcon,
  CheckIcon,
  FileCheck2Icon,
  SparklesIcon,
  WrenchIcon,
  XIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  type ChangeEvent,
  type Dispatch,
  memo,
  type SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { useLocalStorage, useWindowSize } from "usehooks-ts";
import { usePermissions } from "@/hooks/use-permissions";
import type { AgentMeta } from "@/lib/ai/agents/types";
import type { SkillMeta, SkillName } from "@/lib/ai/skills/types";
import {
  ALL_TOOL_NAMES,
  CONFIGURABLE_TOOL_NAMES,
  TOOL_METADATA,
  type ToolName,
} from "@/lib/ai/tools/tool-catalog";
import type { Attachment, ChatMessage } from "@/lib/types";
import { cn, fetcher } from "@/lib/utils";
import {
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "../ai-elements/prompt-input";
import { Button } from "../ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { PaperclipIcon, StopIcon } from "./icons";
import { PreviewAttachment } from "./preview-attachment";
import {
  type SlashCommand,
  SlashCommandMenu,
  slashCommands,
} from "./slash-commands";
import { SuggestedActions } from "./suggested-actions";
import type { VisibilityType } from "./visibility-selector";

const MAX_UPLOAD_SIZE = 1024 * 1024 * 1024;

function _setCookie(name: string, value: string) {
  const maxAge = 60 * 60 * 24 * 365;
  // biome-ignore lint/suspicious/noDocumentCookie: needed for client-side cookie setting
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAge}`;
}

function PureMultimodalInput({
  chatId,
  input,
  setInput,
  status,
  stop,
  attachments,
  setAttachments,
  messages,
  setMessages,
  sendMessage,
  className,
  selectedVisibilityType,
  enabledTools,
  onToolsChange,
  enabledSkills,
  onSkillsChange,
  selectedAgent,
  onAgentChange,
  editingMessage,
  onCancelEdit,
  isLoading,
}: {
  chatId: string;
  input: string;
  setInput: Dispatch<SetStateAction<string>>;
  status: UseChatHelpers<ChatMessage>["status"];
  stop: () => void;
  attachments: Attachment[];
  setAttachments: Dispatch<SetStateAction<Attachment[]>>;
  messages: UIMessage[];
  setMessages: UseChatHelpers<ChatMessage>["setMessages"];
  sendMessage:
    | UseChatHelpers<ChatMessage>["sendMessage"]
    | (() => Promise<void>);
  className?: string;
  selectedVisibilityType: VisibilityType;
  selectedModelId: string;
  onModelChange?: (modelId: string) => void;
  enabledTools?: ToolName[];
  onToolsChange?: (tools: ToolName[]) => void;
  enabledSkills?: SkillName[];
  onSkillsChange?: (skills: SkillName[]) => void;
  selectedAgent?: string;
  onAgentChange?: (agentId: string) => void;
  editingMessage?: ChatMessage | null;
  onCancelEdit?: () => void;
  isLoading?: boolean;
}) {
  const router = useRouter();
  const { setTheme, resolvedTheme } = useTheme();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { width } = useWindowSize();
  const hasAutoFocused = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  useEffect(() => {
    if (!hasAutoFocused.current && width) {
      const timer = setTimeout(() => {
        textareaRef.current?.focus();
        hasAutoFocused.current = true;
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [width]);

  const [localStorageInput, setLocalStorageInput] = useLocalStorage(
    "input",
    "",
    { initializeWithValue: false }
  );

  useEffect(() => {
    if (textareaRef.current) {
      const domValue = textareaRef.current.value;
      const finalValue = domValue || localStorageInput || "";
      setInput(finalValue);
    }
  }, [localStorageInput, setInput]);

  useEffect(() => {
    setLocalStorageInput(input);
  }, [input, setLocalStorageInput]);

  const handleInput = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = event.target.value;
    setInput(val);

    if (val.startsWith("/") && !val.includes(" ")) {
      setSlashOpen(true);
      setSlashQuery(val.slice(1));
      setSlashIndex(0);
    } else {
      setSlashOpen(false);
    }
  };

  const handleSlashSelect = (cmd: SlashCommand) => {
    setSlashOpen(false);
    setInput("");
    switch (cmd.action) {
      case "new":
        router.push("/");
        break;
      case "clear":
        setMessages(() => []);
        break;
      case "rename":
        toast("Rename is available from the sidebar chat menu.");
        break;
      case "model": {
        const modelBtn = document.querySelector<HTMLButtonElement>(
          "[data-testid='model-selector']"
        );
        modelBtn?.click();
        break;
      }
      case "theme":
        setTheme(resolvedTheme === "dark" ? "light" : "dark");
        break;
      case "delete":
        toast("删除此聊天记录?", {
          action: {
            label: "删除",
            onClick: () => {
              fetch(
                `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/chat?id=${chatId}`,
                { method: "DELETE" }
              );
              router.push("/");
              toast.success("聊天已删除");
            },
          },
        });
        break;
      case "purge":
        toast("删除所有聊天记录?", {
          action: {
            label: "删除所有",
            onClick: () => {
              fetch(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/history`, {
                method: "DELETE",
              });
              router.push("/");
              toast.success("所有聊天均已删除");
            },
          },
        });
        break;
      default:
        break;
    }
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadQueue, setUploadQueue] = useState<string[]>([]);
  const [slashOpen, setSlashOpen] = useState(false);
  const [slashQuery, setSlashQuery] = useState("");
  const [slashIndex, setSlashIndex] = useState(0);
  const [isDragOver, setIsDragOver] = useState(false);
  const dragCounterRef = useRef(0);

  const uploadFile = useCallback(
    async (file: File) => {
      if (file.size > MAX_UPLOAD_SIZE) {
        toast.error("File size should be less than 1GB");
        return;
      }

      const formData = new FormData();
      formData.append("file", file);
      formData.append("chatId", chatId);

      try {
        const response = await fetch(
          `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/files/upload`,
          {
            method: "POST",
            body: formData,
          }
        );

        if (response.ok) {
          const data = await response.json();
          const { url, pathname, contentType, preview } = data;

          return {
            url,
            name: pathname,
            contentType,
            preview,
          };
        }
        const { error } = await response.json();
        toast.error(error);
      } catch (_error) {
        toast.error("Failed to upload file, please try again!");
      }
    },
    [chatId]
  );

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current++;
    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      setIsDragOver(true);
    }
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current--;
    if (dragCounterRef.current === 0) {
      setIsDragOver(false);
    }
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragOver(false);
      dragCounterRef.current = 0;

      const files = Array.from(e.dataTransfer.files || []);
      if (files.length === 0) {
        return;
      }

      setUploadQueue(files.map((file) => file.name));

      const uploadPromises = files.map((file) => uploadFile(file));
      const uploadedAttachments = await Promise.all(uploadPromises);
      const successfullyUploadedAttachments = uploadedAttachments.filter(
        (attachment) => attachment !== undefined
      );

      setAttachments((currentAttachments) => [
        ...currentAttachments,
        ...successfullyUploadedAttachments,
      ]);

      setUploadQueue([]);
    },
    [setAttachments, uploadFile]
  );

  // Guard against duplicate submissions during the window between sendMessage()
  // and the status flipping to "submitted" (notably when a file upload is slow).
  useEffect(() => {
    if (status === "ready" || status === "error") {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  }, [status]);

  const submitForm = useCallback(() => {
    if (isSubmittingRef.current) {
      return;
    }

    window.history.pushState(
      {},
      "",
      `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/chat/${chatId}`
    );

    // 构建附件信息：图片发送 file part（模型有 vision 时直接作为图片上下文），其余发送文件名标记
    const attachmentParts = attachments.flatMap((a) => {
      const parts: Array<
        | { type: "text"; text: string }
        | { type: "file"; mediaType: string; filename: string; url: string }
      > = [];
      if (a.contentType.startsWith("image/")) {
        // 图片通过 file part 直接传给模型，无需再附加 [File:] 文本
        parts.push({
          type: "file",
          mediaType: a.contentType,
          filename: a.name,
          url: a.url,
        });
      } else {
        // 非图片文件：发送文件名标记供 AI 理解
        parts.push({
          type: "text",
          text: `[File: ${a.name}]`,
        });
      }
      return parts;
    });

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    sendMessage({
      role: "user",
      parts: [
        ...attachmentParts,
        {
          type: "text",
          text: input,
        },
      ],
    });

    setAttachments([]);
    setLocalStorageInput("");
    setInput("");

    if (width && width > 768) {
      textareaRef.current?.focus();
    }
  }, [
    input,
    setInput,
    attachments,
    sendMessage,
    setAttachments,
    setLocalStorageInput,
    width,
    chatId,
    enabledTools,
  ]);

  const handleFileChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files || []);

      // 重置 input value，允许再次上传相同文件
      event.target.value = "";

      setUploadQueue(files.map((file) => file.name));

      try {
        const uploadPromises = files.map((file) => uploadFile(file));
        const uploadedAttachments = await Promise.all(uploadPromises);
        const successfullyUploadedAttachments = uploadedAttachments.filter(
          (attachment) => attachment !== undefined
        );

        setAttachments((currentAttachments) => [
          ...currentAttachments,
          ...successfullyUploadedAttachments,
        ]);
      } catch (_error) {
        toast.error("Failed to upload files");
      } finally {
        setUploadQueue([]);
      }
    },
    [setAttachments, uploadFile]
  );

  const handlePaste = useCallback(
    async (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) {
        return;
      }

      const imageItems = Array.from(items).filter((item) =>
        item.type.startsWith("image/")
      );

      if (imageItems.length === 0) {
        return;
      }

      event.preventDefault();

      setUploadQueue((prev) => [...prev, "Pasted image"]);

      try {
        const uploadPromises = imageItems
          .map((item) => item.getAsFile())
          .filter((file): file is File => file !== null)
          .map((file) => uploadFile(file));

        const uploadedAttachments = await Promise.all(uploadPromises);
        const successfullyUploadedAttachments = uploadedAttachments.filter(
          (attachment) =>
            attachment !== undefined &&
            attachment.url !== undefined &&
            attachment.contentType !== undefined
        );

        setAttachments((curr) => [
          ...curr,
          ...(successfullyUploadedAttachments as Attachment[]),
        ]);
      } catch (_error) {
        toast.error("Failed to upload pasted image(s)");
      } finally {
        setUploadQueue([]);
      }
    },
    [setAttachments, uploadFile]
  );

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) {
      return;
    }

    textarea.addEventListener("paste", handlePaste);
    return () => textarea.removeEventListener("paste", handlePaste);
  }, [handlePaste]);

  return (
    <div
      className={cn("relative flex w-full flex-col", className)}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {editingMessage && onCancelEdit && (
        <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
          <span>Editing message</span>
          <button
            className="rounded px-1.5 py-0.5 text-muted-foreground/50 transition-colors hover:bg-muted hover:text-foreground"
            onMouseDown={(e) => {
              e.preventDefault();
              onCancelEdit();
            }}
            type="button"
          >
            Cancel
          </button>
        </div>
      )}

      {!editingMessage &&
        !isLoading &&
        messages.length === 0 &&
        attachments.length === 0 &&
        uploadQueue.length === 0 && (
          <SuggestedActions
            chatId={chatId}
            selectedVisibilityType={selectedVisibilityType}
            sendMessage={sendMessage}
          />
        )}

      <input
        accept="image/jpeg,image/png,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,application/csv,text/plain,.txt,text/markdown,.md,application/vnd.openxmlformats-officedocument.presentationml.presentation,.pptx,application/vnd.ms-powerpoint,.ppt,application/pdf,.pdf,text/html,.html,.htm,application/acad,.dwg,application/dxf,.dxf"
        className="pointer-events-none fixed -top-4 -left-4 size-0.5 opacity-0"
        multiple
        onChange={handleFileChange}
        ref={fileInputRef}
        tabIndex={-1}
        type="file"
      />

      <div className="relative">
        {slashOpen && (
          <SlashCommandMenu
            onClose={() => setSlashOpen(false)}
            onSelect={handleSlashSelect}
            query={slashQuery}
            selectedIndex={slashIndex}
          />
        )}
      </div>

      {(attachments.length > 0 || uploadQueue.length > 0) && (
        <div
          className="flex w-full flex-row flex-wrap gap-2 px-1 pb-2"
          data-testid="attachments-preview"
        >
          {attachments.map((attachment) => (
            <PreviewAttachment
              attachment={attachment}
              key={attachment.url}
              onRemove={() => {
                setAttachments((currentAttachments) =>
                  currentAttachments.filter((a) => a.url !== attachment.url)
                );
                if (fileInputRef.current) {
                  fileInputRef.current.value = "";
                }
              }}
            />
          ))}

          {uploadQueue.map((filename) => (
            <PreviewAttachment
              attachment={{
                url: "",
                name: filename,
                contentType: "",
              }}
              isUploading={true}
              key={filename}
            />
          ))}
        </div>
      )}

      <PromptInput
        className="[&>div]:rounded-2xl [&>div]:border [&>div]:border-border/30 [&>div]:bg-card/70 [&>div]:shadow-[var(--shadow-composer)] [&>div]:transition-shadow [&>div]:duration-300 [&>div]:focus-within:shadow-[var(--shadow-composer-focus)]"
        onSubmit={() => {
          if (input.startsWith("/")) {
            const query = input.slice(1).trim();
            const cmd = slashCommands.find((c) => c.name === query);
            if (cmd) {
              handleSlashSelect(cmd);
            }
            return;
          }
          if (!input.trim() && attachments.length === 0) {
            return;
          }
          if (status === "ready" || status === "error") {
            submitForm();
          } else {
            toast.error("请稍等，模型正在完成回复，请耐心等待！");
          }
        }}
      >
        <PromptInputTextarea
          className="min-h-24 text-[13px] leading-relaxed px-4 pt-3.5 pb-1.5 placeholder:text-muted-foreground/35"
          data-testid="multimodal-input"
          onChange={handleInput}
          onKeyDown={(e) => {
            if (slashOpen) {
              const filtered = slashCommands.filter((cmd) =>
                cmd.name.startsWith(slashQuery.toLowerCase())
              );
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSlashIndex((i) => Math.min(i + 1, filtered.length - 1));
                return;
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setSlashIndex((i) => Math.max(i - 1, 0));
                return;
              }
              if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                if (filtered[slashIndex]) {
                  handleSlashSelect(filtered[slashIndex]);
                }
                return;
              }
              if (e.key === "Escape") {
                e.preventDefault();
                setSlashOpen(false);
                return;
              }
            }
            if (e.key === "Escape" && editingMessage && onCancelEdit) {
              e.preventDefault();
              onCancelEdit();
            }
          }}
          placeholder={editingMessage ? "编辑你的信息" : "和我聊聊天吧"}
          ref={textareaRef}
          value={input}
        />
        <PromptInputFooter className="px-3 pb-3">
          <PromptInputTools>
            <AttachmentsButton fileInputRef={fileInputRef} status={status} />
            {!selectedAgent && (
              <>
                <ToolSelectorCompact
                  enabledTools={enabledTools ?? [...ALL_TOOL_NAMES]}
                  onToolsChange={onToolsChange}
                />
                <SkillSelectorCompact
                  enabledSkills={enabledSkills ?? []}
                  onSkillsChange={onSkillsChange}
                />
              </>
            )}
            <AgentSelectorCompact
              onAgentChange={onAgentChange}
              selectedAgent={selectedAgent}
            />
          </PromptInputTools>

          {status === "submitted" || status === "streaming" ? (
            <StopButton chatId={chatId} setMessages={setMessages} stop={stop} />
          ) : (
            <PromptInputSubmit
              className={cn(
                "h-7 w-7 rounded-xl transition-all duration-200",
                input.trim()
                  ? "bg-foreground text-background hover:bg-foreground/70 active:scale-95 cursor-pointer"
                  : "bg-muted text-muted-foreground/25 cursor-not-allowed"
              )}
              data-testid="send-button"
              disabled={
                !input.trim() ||
                isSubmitting ||
                uploadQueue.length > 0 ||
                status !== "ready"
              }
              status={status}
              variant="secondary"
            >
              <ArrowUpIcon className="size-4" />
            </PromptInputSubmit>
          )}
        </PromptInputFooter>
      </PromptInput>

      {isDragOver && (
        <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center rounded-2xl border-2 border-dashed border-primary/60 bg-background/80 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-2 text-primary">
            <svg
              className="size-10"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              viewBox="0 0 24 24"
            >
              <path
                d="M12 16V4m0 0L8 8m4-4l4 4M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="font-medium text-sm">释放以上传文件</span>
          </div>
        </div>
      )}
    </div>
  );
}

export const MultimodalInput = memo(
  PureMultimodalInput,
  (prevProps, nextProps) => {
    if (prevProps.input !== nextProps.input) {
      return false;
    }
    if (prevProps.status !== nextProps.status) {
      return false;
    }
    if (!equal(prevProps.attachments, nextProps.attachments)) {
      return false;
    }
    if (prevProps.selectedVisibilityType !== nextProps.selectedVisibilityType) {
      return false;
    }
    if (prevProps.selectedModelId !== nextProps.selectedModelId) {
      return false;
    }
    if (prevProps.selectedAgent !== nextProps.selectedAgent) {
      return false;
    }
    if (prevProps.editingMessage !== nextProps.editingMessage) {
      return false;
    }
    if (prevProps.isLoading !== nextProps.isLoading) {
      return false;
    }
    if (prevProps.messages.length !== nextProps.messages.length) {
      return false;
    }
    if (!equal(prevProps.enabledTools, nextProps.enabledTools)) {
      return false;
    }
    if (!equal(prevProps.enabledSkills, nextProps.enabledSkills)) {
      return false;
    }

    return true;
  }
);

function PureAgentSelectorCompact({
  selectedAgent,
  onAgentChange,
}: {
  selectedAgent?: string;
  onAgentChange?: (agentId: string) => void;
}) {
  const { data } = useSWR<{ agents: AgentMeta[] }>(
    `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/agents`,
    fetcher,
    { revalidateOnFocus: false }
  );
  const agents = data?.agents ?? [];

  const selected = agents.find((a) => a.id === selectedAgent);

  if (selected) {
    // 已选中智能体：仅显示该智能体 + 取消按钮（同一背景内），工具/技能/其他智能体被隐藏。
    return (
      <div
        className="flex h-7 items-center gap-1 rounded-lg bg-muted/70 pl-2 pr-1 text-[12px] text-foreground"
        data-testid="agent-selector"
      >
        <FileCheck2Icon className="size-3.5 shrink-0" />
        <span className="truncate leading-none">{selected.label}</span>
        <button
          aria-label={`取消 ${selected.label}`}
          className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground/60 transition-colors hover:bg-muted hover:text-foreground"
          data-testid="agent-selector-cancel"
          onClick={() => onAgentChange?.("")}
          title="取消选择"
          type="button"
        >
          <XIcon className="size-3.5" />
        </button>
      </div>
    );
  }

  return (
    <>
      {agents.map((agent) => (
        <Button
          className="h-7 gap-1.5 rounded-lg px-2 text-[12px] text-foreground transition-colors hover:text-foreground"
          data-testid={`agent-selector-${agent.id}`}
          key={agent.id}
          onClick={() => onAgentChange?.(agent.id)}
          title={agent.description}
          variant="ghost"
        >
          <FileCheck2Icon className="size-3.5 shrink-0" />
          <span className="truncate">{agent.label}</span>
        </Button>
      ))}
    </>
  );
}

const AgentSelectorCompact = memo(
  PureAgentSelectorCompact,
  (prevProps, nextProps) => prevProps.selectedAgent === nextProps.selectedAgent
);

function PureToolSelectorCompact({
  enabledTools,
  onToolsChange,
}: {
  enabledTools: ToolName[];
  onToolsChange?: (tools: ToolName[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const { isAllowedTool } = usePermissions();
  // Hide tools the user's role cannot invoke.
  const configurableTools = CONFIGURABLE_TOOL_NAMES.filter((name) =>
    isAllowedTool.has(name)
  );
  const enabledCount = configurableTools.filter((t) =>
    enabledTools.includes(t)
  ).length;

  const toggleTool = (name: ToolName) => {
    const next = enabledTools.includes(name)
      ? enabledTools.filter((t) => t !== name)
      : [...enabledTools, name];
    onToolsChange?.(next);
  };

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger asChild>
        <Button
          className={cn(
            "h-7 gap-1.5 rounded-lg px-2 text-[12px] transition-colors",
            enabledCount === 0
              ? "text-muted-foreground hover:text-foreground"
              : "text-foreground"
          )}
          variant="ghost"
        >
          <WrenchIcon className="size-3.5" />
          <span>工具</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-2" side="top">
        <div className="mb-1.5 px-1 text-[11px] font-medium text-muted-foreground">
          启用的工具
        </div>
        <div className="flex flex-col gap-0.5">
          {configurableTools.map((name) => {
            const enabled = enabledTools.includes(name);
            const meta = TOOL_METADATA[name];
            return (
              <button
                className="flex w-full cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-muted"
                key={name}
                onClick={() => toggleTool(name)}
                type="button"
              >
                <div
                  className={cn(
                    "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border transition-colors",
                    enabled
                      ? "border-foreground bg-foreground text-background"
                      : "border-muted-foreground/40 bg-transparent"
                  )}
                >
                  {enabled && <CheckIcon className="size-3" />}
                </div>
                <div className="min-w-0">
                  <div className="text-[12px] font-medium leading-snug">
                    {meta.label}
                  </div>
                  <div className="text-[11px] leading-snug text-muted-foreground">
                    {meta.description}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

const ToolSelectorCompact = memo(
  PureToolSelectorCompact,
  (prevProps, nextProps) => {
    // 使用 deep-equal 比较 enabledTools 数组内容
    return equal(prevProps.enabledTools, nextProps.enabledTools);
  }
);

function PureSkillSelectorCompact({
  enabledSkills,
  onSkillsChange,
}: {
  enabledSkills: SkillName[];
  onSkillsChange?: (skills: SkillName[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const { isAllowedSkill } = usePermissions();
  const { data } = useSWR<{ skills: SkillMeta[] }>(
    `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/skills`,
    fetcher,
    { revalidateOnFocus: false }
  );
  const skills = (data?.skills ?? []).filter((s) => isAllowedSkill.has(s.name));
  const validSkillNames = useMemo(
    () => new Set(skills.map((s) => s.name)),
    [skills]
  );
  const enabledCount = enabledSkills.filter((s) =>
    validSkillNames.has(s)
  ).length;

  // Clean up stale skill names from localStorage on every load
  useEffect(() => {
    const stale = enabledSkills.filter((s) => !validSkillNames.has(s));
    if (stale.length > 0) {
      onSkillsChange?.(enabledSkills.filter((s) => validSkillNames.has(s)));
    }
  }, [validSkillNames]);

  const toggleSkill = (name: SkillName) => {
    const next = enabledSkills.includes(name)
      ? enabledSkills.filter((s) => s !== name)
      : [...enabledSkills, name];
    onSkillsChange?.(next);
  };

  if (skills.length === 0) {
    return null;
  }

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger asChild>
        <Button
          className={cn(
            "h-7 gap-1.5 rounded-lg px-2 text-[12px] transition-colors",
            enabledCount === 0
              ? "text-muted-foreground hover:text-foreground"
              : "text-foreground"
          )}
          variant="ghost"
        >
          <SparklesIcon className="size-3.5" />
          <span>技能</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-2" side="top">
        <div className="mb-1.5 px-1 text-[11px] font-medium text-muted-foreground">
          启用的技能
        </div>
        <div className="flex flex-col gap-0.5">
          {skills.map((skill) => {
            const enabled = enabledSkills.includes(skill.name);
            return (
              <button
                className="flex w-full cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-muted"
                key={skill.name}
                onClick={() => toggleSkill(skill.name)}
                type="button"
              >
                <div
                  className={cn(
                    "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border transition-colors",
                    enabled
                      ? "border-foreground bg-foreground text-background"
                      : "border-muted-foreground/40 bg-transparent"
                  )}
                >
                  {enabled && <CheckIcon className="size-3" />}
                </div>
                <div className="min-w-0">
                  <div className="text-[12px] font-medium leading-snug">
                    {skill.label}
                  </div>
                  <div className="text-[11px] leading-snug text-muted-foreground line-clamp-2">
                    {skill.description}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

const SkillSelectorCompact = memo(
  PureSkillSelectorCompact,
  (prevProps, nextProps) =>
    equal(prevProps.enabledSkills, nextProps.enabledSkills)
);

function PureAttachmentsButton({
  fileInputRef,
  status,
}: {
  fileInputRef: React.MutableRefObject<HTMLInputElement | null>;
  status: UseChatHelpers<ChatMessage>["status"];
}) {
  return (
    <Button
      className="h-7 w-7 rounded-lg border border-border/40 p-1 text-foreground transition-colors hover:border-border hover:text-foreground"
      data-testid="attachments-button"
      disabled={status !== "ready"}
      onClick={(event) => {
        event.preventDefault();
        fileInputRef.current?.click();
      }}
      variant="ghost"
    >
      <PaperclipIcon size={14} style={{ width: 14, height: 14 }} />
    </Button>
  );
}

const AttachmentsButton = memo(PureAttachmentsButton);

function PureStopButton({
  stop,
  setMessages,
  chatId,
}: {
  stop: () => void;
  setMessages: UseChatHelpers<ChatMessage>["setMessages"];
  chatId: string;
}) {
  return (
    <Button
      className="h-7 w-7 rounded-xl bg-foreground p-1 text-background transition-all duration-200 hover:opacity-85 active:scale-95 cursor-pointer disabled:bg-muted disabled:text-muted-foreground/25 disabled:cursor-not-allowed"
      data-testid="stop-button"
      onClick={(event) => {
        event.preventDefault();

        // 1) 通知服务端显式停止：生成已与连接生命周期解耦（断开不再取消
        //    生成），必须走 stop 端点 abort 后台任务。先于本地 stop() 触发，
        //    尽早释放上游 LLM 连接。
        fetch(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/chat/stop`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chatId }),
        }).catch(() => {
          // 停止请求失败不阻塞本地中断，后端 onFinish 兜底落库。
        });

        // 2) 中止本地流式读取（AI SDK 会 abort fetch / stream）
        stop();

        // 3) 立即冻结 UI：移除当前正在流式生成的 assistant 的增量内容，
        //    避免 stop() 之后仍然有残余 chunk 追加到最后一条消息上。
        setMessages((prev) => {
          if (!prev?.length) {
            return prev;
          }

          const next = [...prev];
          const last = next.at(-1);

          // 只处理 assistant 的最后一条消息（通常是 streaming 的那条）
          if (last && (last as any).role === "assistant") {
            // 尽量保留已生成内容，但阻断继续写入的 parts
            // - 对于 parts 结构，复制一份并去掉可能的 'reasoning' / tool-call 占位等
            // - 对于非 parts 的实现，至少保证对象引用变更，触发渲染冻结
            const parts = (last as any).parts;
            if (Array.isArray(parts)) {
              (last as any).parts = parts.filter((p: any) => {
                // 保留最终输出文本，丢弃思考/增量指令等（不同模型/SDK 类型可能不同）
                if (!p) {
                  return false;
                }
                if (p.type === "reasoning") {
                  return false;
                }
                if (p.type === "tool-call") {
                  return false;
                }
                if (p.type === "tool-result") {
                  return false;
                }
                return true;
              });
            }

            // 某些实现会在 message 上挂 streaming 标记，这里移除以避免继续被当作可追加
            if ("status" in (last as any)) {
              try {
                (last as any).status = "done";
              } catch {
                // ignore
              }
            }

            // 使用 at(-1) 对应的索引位置，避免 lint 提示
            next[next.length - 1] = { ...(last as any) };
          }

          return next;
        });
      }}
      type="button"
    >
      <StopIcon size={14} />
    </Button>
  );
}

const StopButton = memo(PureStopButton);
