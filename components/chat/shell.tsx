"use client";

import { CodeIcon, EyeIcon, Share2Icon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useWindowSize } from "usehooks-ts";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useActiveChat } from "@/hooks/use-active-chat";
import {
  initialArtifactData,
  useArtifact,
  useArtifactSelector,
} from "@/hooks/use-artifact";
import { useResizeHandle } from "@/hooks/use-resize-handle";
import type { Attachment, ChatMessage } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Artifact } from "./artifact";
import { ChatHeader } from "./chat-header";
import { DataStreamHandler } from "./data-stream-handler";
import { useDataStream } from "./data-stream-provider";
import { submitEditedMessage } from "./message-editor";
import { Messages } from "./messages";
import { MultimodalInput } from "./multimodal-input";
import { RagPreviewPanel } from "./rag-preview-panel";
import {
  isSourceViewable,
  WorkspaceFileExplorer,
} from "./workspace-file-explorer";

export function ChatShell() {
  const {
    chatId,
    messages,
    setMessages,
    sendMessage,
    status,
    stop,
    regenerate,
    addToolApprovalResponse,
    input,
    setInput,
    visibilityType,
    isReadonly,
    isLoading,
    votes,
    currentModelId,
    setCurrentModelId,
    enabledTools,
    setEnabledTools,
    enabledSkills,
    setEnabledSkills,
    selectedAgent,
    setSelectedAgent,
    showCreditCardAlert,
    setShowCreditCardAlert,
  } = useActiveChat();

  const [editingMessage, setEditingMessage] = useState<ChatMessage | null>(
    null
  );
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const isArtifactVisible = useArtifactSelector((state) => state.isVisible);
  const { setArtifact } = useArtifact();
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
    width: rightPanelWidth,
    containerRef: shellContainerRef,
    ResizeHandle,
  } = useResizeHandle(10);

  // Artifact takes priority — reset workspace if artifact opens
  useEffect(() => {
    if (isArtifactVisible) {
      setActiveSidePanel(null);
    }
  }, [isArtifactVisible, setActiveSidePanel]);

  // RAG preview takes priority over workspace — reset workspace if RAG opens
  useEffect(() => {
    if (ragPreview) {
      setActiveSidePanel(null);
    }
  }, [ragPreview, setActiveSidePanel]);

  const isPanelVisible =
    isArtifactVisible || activeSidePanel === "workspace" || !!ragPreview;
  const showWorkspace = activeSidePanel === "workspace";
  const showRag = !!ragPreview && !isArtifactVisible && !showWorkspace;

  const stopRef = useRef(stop);
  stopRef.current = stop;

  const prevChatIdRef = useRef(chatId);
  useEffect(() => {
    if (prevChatIdRef.current !== chatId) {
      prevChatIdRef.current = chatId;
      stopRef.current();
      setArtifact(initialArtifactData);
      setEditingMessage(null);
      setAttachments([]);
      setActiveSidePanel(null);
      setWorkspaceSelectedFile(null);
    }
  }, [chatId, setArtifact, setActiveSidePanel, setWorkspaceSelectedFile]);

  const toggleWorkspace = () => {
    setActiveSidePanel((prev) => (prev === "workspace" ? null : "workspace"));
  };

  return (
    <>
      <div
        className="flex h-dvh min-w-0 flex-row overflow-hidden"
        ref={shellContainerRef}
      >
        <div
          className={cn(
            "flex min-w-0 flex-col bg-sidebar transition-[width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
            isPanelVisible ? "" : "w-full"
          )}
          style={
            isPanelVisible ? { width: rightPanelWidth ?? "40%" } : undefined
          }
        >
          <ChatHeader
            chatId={chatId}
            isReadonly={isReadonly}
            onModelChange={setCurrentModelId}
            selectedModelId={currentModelId}
            selectedVisibilityType={visibilityType}
          />

          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-background md:rounded-tl-[12px] md:border-t md:border-l md:border-border/40">
            <Messages
              addToolApprovalResponse={addToolApprovalResponse}
              chatId={chatId}
              isArtifactVisible={isArtifactVisible}
              isLoading={isLoading}
              isReadonly={isReadonly}
              messages={messages}
              onEditMessage={(msg) => {
                const text = msg.parts
                  ?.filter((p) => p.type === "text")
                  .map((p) => p.text)
                  .join("");
                setInput(text ?? "");
                setEditingMessage(msg);
              }}
              regenerate={regenerate}
              selectedModelId={currentModelId}
              setMessages={setMessages}
              status={status}
              votes={votes}
            />

            <div className="sticky bottom-0 z-1 mx-auto flex w-full max-w-4xl gap-2 border-t-0 bg-background px-2 pb-3 md:px-4 md:pb-4">
              {!isReadonly && (
                <MultimodalInput
                  attachments={attachments}
                  chatId={chatId}
                  editingMessage={editingMessage}
                  enabledSkills={enabledSkills}
                  enabledTools={enabledTools}
                  input={input}
                  isLoading={isLoading}
                  messages={messages}
                  onAgentChange={setSelectedAgent}
                  onCancelEdit={() => {
                    setEditingMessage(null);
                    setInput("");
                  }}
                  onModelChange={setCurrentModelId}
                  onSkillsChange={setEnabledSkills}
                  onToolsChange={setEnabledTools}
                  selectedAgent={selectedAgent}
                  selectedModelId={currentModelId}
                  selectedVisibilityType={visibilityType}
                  sendMessage={
                    editingMessage
                      ? async () => {
                          const msg = editingMessage;
                          setEditingMessage(null);
                          await submitEditedMessage({
                            message: msg,
                            text: input,
                            setMessages,
                            regenerate,
                          });
                          setInput("");
                        }
                      : sendMessage
                  }
                  setAttachments={setAttachments}
                  setInput={setInput}
                  setMessages={setMessages}
                  status={status}
                  stop={stop}
                />
              )}
            </div>
          </div>
        </div>

        {isPanelVisible && !isMobile && <ResizeHandle />}

        <Artifact
          addToolApprovalResponse={addToolApprovalResponse}
          attachments={attachments}
          chatId={chatId}
          input={input}
          isReadonly={isReadonly}
          messages={messages}
          regenerate={regenerate}
          selectedModelId={currentModelId}
          selectedVisibilityType={visibilityType}
          sendMessage={sendMessage}
          setAttachments={setAttachments}
          setInput={setInput}
          setMessages={setMessages}
          status={status}
          stop={stop}
          votes={votes}
        />

        {showWorkspace && !isArtifactVisible && (
          <div className="flex h-dvh min-w-0 flex-1 shrink-0 flex-col overflow-hidden border-l border-border/50 bg-sidebar transition-[width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]">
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
                  onClick={async () => {
                    if (!workspaceSelectedFile) {
                      return;
                    }
                    const shareUrl = `${window.location.origin}/workspace/${encodeURIComponent(chatId)}/${workspaceSelectedFile.split("/").map(encodeURIComponent).join("/")}`;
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
                  onClick={toggleWorkspace}
                  title="关闭工作空间"
                  type="button"
                >
                  <XIcon className="size-4" />
                </button>
              </div>
            </div>
            <div className="relative flex-1 overflow-hidden bg-background">
              <WorkspaceFileExplorer
                chatId={chatId}
                onClose={toggleWorkspace}
                onFileSelect={setWorkspaceSelectedFile}
                onViewModeChange={setWorkspaceViewMode}
                selectedFile={workspaceSelectedFile}
                viewMode={workspaceViewMode}
              />
            </div>
          </div>
        )}

        {showRag && (
          <RagPreviewPanel
            isMobile={isMobile}
            onClose={() => setRagPreview(null)}
            preview={ragPreview}
          />
        )}
      </div>

      <DataStreamHandler />

      <AlertDialog
        onOpenChange={setShowCreditCardAlert}
        open={showCreditCardAlert}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Activate AI Gateway</AlertDialogTitle>
            <AlertDialogDescription>
              This application requires{" "}
              {process.env.NODE_ENV === "production" ? "the owner" : "you"} to
              activate Vercel AI Gateway.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                window.open(
                  "https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai%3Fmodal%3Dadd-credit-card",
                  "_blank"
                );
                window.location.href = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/`;
              }}
            >
              Activate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
