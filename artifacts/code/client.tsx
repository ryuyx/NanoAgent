import { toast } from "sonner";
import { CodeEditor } from "@/components/chat/code-editor";
import {
  Console,
  type ConsoleOutput,
  type ConsoleOutputContent,
} from "@/components/chat/console";
import { Artifact } from "@/components/chat/create-artifact";
import {
  CodeIcon,
  CopyIcon,
  LogsIcon,
  MessageIcon,
  PlayIcon,
  PreviewIcon,
  RedoIcon,
  UndoIcon,
} from "@/components/chat/icons";
import { generateUUID } from "@/lib/utils";

type Metadata = {
  outputs: ConsoleOutput[];
  isPreviewMode: boolean;
};

export const codeArtifact = new Artifact<"code", Metadata>({
  kind: "code",
  description:
    "Useful for code generation; Code execution is only available for python code.",
  initialize: ({ setMetadata }) => {
    setMetadata({
      outputs: [],
      isPreviewMode: false,
    });
  },
  onStreamPart: ({ streamPart, setArtifact }) => {
    if (streamPart.type === "data-codeDelta") {
      setArtifact((draftArtifact) => ({
        ...draftArtifact,
        content: streamPart.data,
        isVisible:
          draftArtifact.status === "streaming" &&
          draftArtifact.content.length > 300 &&
          draftArtifact.content.length < 310
            ? true
            : draftArtifact.isVisible,
        status: "streaming",
      }));
    }
  },
  content: ({ metadata, setMetadata, content, ...props }) => {
    const isHtml =
      content.trim().toLowerCase().startsWith("<!doctype html") ||
      content.trim().toLowerCase().startsWith("<html") ||
      (content.includes("<") &&
        content.includes("</") &&
        content.includes("table"));

    return (
      <>
        <div className="relative min-h-[1000px]">
          {metadata?.isPreviewMode && isHtml ? (
            <div className="w-full h-full min-h-[1000px] bg-white">
              <iframe
                className="w-full h-full min-h-[1000px] border-0"
                sandbox="allow-scripts"
                srcDoc={content}
                title="HTML Preview"
              />
            </div>
          ) : (
            <CodeEditor content={content} {...props} />
          )}
        </div>

        {metadata?.outputs && !metadata.isPreviewMode && (
          <Console
            consoleOutputs={metadata.outputs}
            setConsoleOutputs={() => {
              setMetadata({
                ...metadata,
                outputs: [],
              });
            }}
          />
        )}
      </>
    );
  },
  actions: [
    {
      icon: <PlayIcon size={18} />,
      label: "Run",
      description: "Execute code",
      onClick: async ({ content, setMetadata, chatId }) => {
        const runId = generateUUID();
        const outputContent: ConsoleOutputContent[] = [];

        setMetadata((metadata) => ({
          ...metadata,
          outputs: [
            ...metadata.outputs,
            {
              id: runId,
              contents: [],
              status: "in_progress",
            },
          ],
        }));

        try {
          const response = await fetch("/api/sandbox/execute", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code: content, chatId }),
          });

          if (!response.ok) {
            throw new Error(`Server error: ${response.statusText}`);
          }

          if (!response.body) {
            throw new Error("No response body");
          }

          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let sseBuffer = "";
          let reading = true;

          while (reading) {
            const { done, value } = await reader.read();
            reading = !done;
            if (done) {
              break;
            }

            sseBuffer += decoder.decode(value, { stream: true });
            const events = sseBuffer.split("\n\n");
            sseBuffer = events.pop() ?? "";

            for (const event of events) {
              if (!event.startsWith("data: ")) {
                continue;
              }
              try {
                const parsed = JSON.parse(event.slice(6)) as {
                  type: string;
                  value: string;
                };
                if (parsed.type === "status") {
                  setMetadata((metadata) => ({
                    ...metadata,
                    outputs: [
                      ...metadata.outputs.filter((o) => o.id !== runId),
                      {
                        id: runId,
                        contents: [...outputContent],
                        status:
                          parsed.value === "completed" ? "completed" : "failed",
                      },
                    ],
                  }));
                } else if (parsed.type === "text" || parsed.type === "image") {
                  outputContent.push({
                    type: parsed.type as "text" | "image",
                    value: parsed.value,
                  });
                  setMetadata((metadata) => ({
                    ...metadata,
                    outputs: [
                      ...metadata.outputs.filter((o) => o.id !== runId),
                      {
                        id: runId,
                        contents: [...outputContent],
                        status: "in_progress",
                      },
                    ],
                  }));
                }
              } catch {
                // Skip malformed SSE events
              }
            }
          }
        } catch (error: unknown) {
          setMetadata((metadata) => ({
            ...metadata,
            outputs: [
              ...metadata.outputs.filter((output) => output.id !== runId),
              {
                id: runId,
                contents: [
                  {
                    type: "text",
                    value:
                      error instanceof Error ? error.message : String(error),
                  },
                ],
                status: "failed",
              },
            ],
          }));
        }
      },
    },
    {
      icon: <UndoIcon size={18} />,
      description: "View Previous version",
      onClick: ({ handleVersionChange }) => {
        handleVersionChange("prev");
      },
      isDisabled: ({ currentVersionIndex }) => {
        if (currentVersionIndex === 0) {
          return true;
        }

        return false;
      },
    },
    {
      icon: <RedoIcon size={18} />,
      description: "View Next version",
      onClick: ({ handleVersionChange }) => {
        handleVersionChange("next");
      },
      isDisabled: ({ isCurrentVersion }) => {
        if (isCurrentVersion) {
          return true;
        }

        return false;
      },
    },
    {
      icon: <CopyIcon size={18} />,
      description: "Copy code to clipboard",
      onClick: ({ content }) => {
        navigator.clipboard.writeText(content);
        toast.success("已复制到剪贴板！");
      },
    },
    {
      icon: <PreviewIcon size={18} />,
      description: "Preview HTML",
      onClick: ({ setMetadata }) => {
        setMetadata((metadata) => ({
          ...metadata,
          isPreviewMode: true,
        }));
        toast.success("已切换到预览模式");
      },
      isDisabled: ({ content }) => {
        const isHtml =
          content.trim().toLowerCase().startsWith("<!doctype html") ||
          content.trim().toLowerCase().startsWith("<html") ||
          (content.includes("<") &&
            content.includes("</") &&
            content.includes("table"));
        return !isHtml;
      },
    },
    {
      icon: <CodeIcon size={18} />,
      description: "View Code",
      onClick: ({ setMetadata }) => {
        setMetadata((metadata) => ({
          ...metadata,
          isPreviewMode: false,
        }));
        toast.success("已切换到代码模式");
      },
      isDisabled: ({ metadata }) => {
        return !metadata?.isPreviewMode;
      },
    },
  ],
  toolbar: [
    {
      icon: <MessageIcon />,
      description: "Add comments",
      onClick: ({ sendMessage }) => {
        sendMessage({
          role: "user",
          parts: [
            {
              type: "text",
              text: "Add comments to the code snippet for understanding",
            },
          ],
        });
      },
    },
    {
      icon: <LogsIcon />,
      description: "Add logs",
      onClick: ({ sendMessage }) => {
        sendMessage({
          role: "user",
          parts: [
            {
              type: "text",
              text: "Add logs to the code snippet for debugging",
            },
          ],
        });
      },
    },
  ],
});
