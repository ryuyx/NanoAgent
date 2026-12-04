"use client";

import type { UseChatHelpers } from "@ai-sdk/react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { usePathname } from "next/navigation";
import {
  createContext,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import useSWR, { useSWRConfig } from "swr";
import { unstable_serialize } from "swr/infinite";
import { useLocalStorage } from "usehooks-ts";
import { useDataStream } from "@/components/chat/data-stream-provider";
import type { UIVote } from "@/components/chat/message-actions";
import { getChatHistoryPaginationKey } from "@/components/chat/sidebar-history";
import { toast } from "@/components/chat/toast";
import type { VisibilityType } from "@/components/chat/visibility-selector";
import { useAutoResume } from "@/hooks/use-auto-resume";
import { DEFAULT_CHAT_MODEL } from "@/lib/ai/models";
import type { SkillMeta, SkillName } from "@/lib/ai/skills/types";
import {
  CONFIGURABLE_TOOL_NAMES,
  type ToolName,
} from "@/lib/ai/tools/tool-catalog";
import { ChatbotError } from "@/lib/errors";
import type { ChatMessage } from "@/lib/types";
import { fetcher, fetchWithErrorHandlers, generateUUID } from "@/lib/utils";

// A guest hitting their lifetime message cap is a terminal state, not a
// transient outage: retrying cannot succeed and should not show the retry
// button or the "server is busy" bubble.
function isGuestQuotaError(error: Error): boolean {
  return (
    error instanceof ChatbotError &&
    error.type === "rate_limit" &&
    error.surface === "guest"
  );
}

type ActiveChatContextValue = {
  chatId: string;
  messages: ChatMessage[];
  setMessages: UseChatHelpers<ChatMessage>["setMessages"];
  sendMessage: UseChatHelpers<ChatMessage>["sendMessage"];
  status: UseChatHelpers<ChatMessage>["status"];
  stop: UseChatHelpers<ChatMessage>["stop"];
  regenerate: UseChatHelpers<ChatMessage>["regenerate"];
  addToolApprovalResponse: UseChatHelpers<ChatMessage>["addToolApprovalResponse"];
  input: string;
  setInput: Dispatch<SetStateAction<string>>;
  visibilityType: VisibilityType;
  isReadonly: boolean;
  isLoading: boolean;
  votes: UIVote[] | undefined;
  currentModelId: string;
  setCurrentModelId: (id: string) => void;
  enabledTools: ToolName[];
  setEnabledTools: Dispatch<SetStateAction<ToolName[]>>;
  enabledSkills: SkillName[];
  setEnabledSkills: Dispatch<SetStateAction<SkillName[]>>;
  selectedAgent: string;
  setSelectedAgent: Dispatch<SetStateAction<string>>;
  showCreditCardAlert: boolean;
  setShowCreditCardAlert: Dispatch<SetStateAction<boolean>>;
};

const ActiveChatContext = createContext<ActiveChatContextValue | null>(null);

function extractChatId(pathname: string): string | null {
  const match = pathname.match(/\/chat\/([^/]+)/);
  return match ? match[1] : null;
}

export function ActiveChatProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { setDataStream, setLlmFailed, setLlmRetryStatus } = useDataStream();
  const { mutate } = useSWRConfig();

  const chatIdFromUrl = extractChatId(pathname);
  const isNewChat = !chatIdFromUrl;
  const newChatIdRef = useRef(generateUUID());
  const prevPathnameRef = useRef(pathname);

  if (isNewChat && prevPathnameRef.current !== pathname) {
    newChatIdRef.current = generateUUID();
  }
  prevPathnameRef.current = pathname;

  const chatId = chatIdFromUrl ?? newChatIdRef.current;

  const [currentModelId, setCurrentModelId] = useState(DEFAULT_CHAT_MODEL);
  const currentModelIdRef = useRef(currentModelId);
  useEffect(() => {
    currentModelIdRef.current = currentModelId;
  }, [currentModelId]);

  const [enabledTools, setEnabledTools] = useLocalStorage<ToolName[]>(
    "enabled-tools",
    CONFIGURABLE_TOOL_NAMES,
    { initializeWithValue: false }
  );

  const [enabledSkills, setEnabledSkills] = useLocalStorage<SkillName[]>(
    "enabled-skills",
    [],
    { initializeWithValue: false }
  );

  const [selectedAgent, setSelectedAgent] = useLocalStorage<string>(
    "selected-agent",
    "",
    { initializeWithValue: false }
  );

  // 新用户默认启用所有可用技能
  const { data: skillsData } = useSWR<{ skills: SkillMeta[] }>(
    `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/skills`,
    fetcher,
    { revalidateOnFocus: false }
  );

  // Track processed approval IDs to prevent stale approval-responded parts
  // from re-triggering sendAutomaticallyWhen after the LLM responds.
  const processedApprovalIdsRef = useRef(new Set<string>());

  // 请求中途失败时，向对话区追加一条常驻的 assistant 错误消息。
  // toast 会很快消失，用户可能看不到，因此需要有持久提示。
  const setMessagesRef = useRef<
    ReturnType<typeof useChat<ChatMessage>>["setMessages"] | null
  >(null);

  const initializedRef = useRef(false);
  useEffect(() => {
    if (initializedRef.current) return;
    if (!skillsData?.skills?.length) return;
    // 只在 localStorage 中没有任何技能记录时（空数组）默认全选
    const skillNames = skillsData.skills.map((s) => s.name);
    setEnabledSkills((prev) => {
      if (prev.length === 0) {
        initializedRef.current = true;
        return skillNames;
      }
      initializedRef.current = true;
      return prev;
    });
  }, [skillsData, setEnabledSkills]);

  // 新一轮请求开始时清除之前的失败标记，避免残留的重试按钮。

  // Use a ref to hold the latest functions and values for prepareSendMessagesRequest
  const getLatestChatConfigRef = useRef(() => ({
    currentModelId: currentModelIdRef.current,
    enabledTools,
    enabledSkills,
    selectedAgent,
  }));

  // Update the ref whenever these values change
  useEffect(() => {
    getLatestChatConfigRef.current = () => ({
      currentModelId: currentModelIdRef.current,
      enabledTools,
      enabledSkills,
      selectedAgent,
    });
  }, [enabledTools, enabledSkills, selectedAgent]);

  const [input, setInput] = useState("");
  const [showCreditCardAlert, setShowCreditCardAlert] = useState(false);

  const { data: chatData, isLoading } = useSWR(
    isNewChat
      ? null
      : `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/messages?chatId=${chatId}`,
    fetcher,
    { revalidateOnFocus: false }
  );

  const initialMessages: ChatMessage[] = isNewChat
    ? []
    : (chatData?.messages ?? []);
  const visibility: VisibilityType = isNewChat
    ? "private"
    : (chatData?.visibility ?? "private");

  const {
    messages,
    setMessages,
    sendMessage,
    status,
    stop,
    regenerate,
    resumeStream,
    addToolApprovalResponse,
  } = useChat<ChatMessage>({
    id: chatId,
    messages: initialMessages,
    generateId: generateUUID,
    sendAutomaticallyWhen: ({ messages: currentMessages }) => {
      const lastMessage = currentMessages.at(-1);
      const approvalPart = lastMessage?.parts?.find(
        (part: Record<string, unknown>) =>
          part.state === "approval-responded" &&
          (part.approval as { approved?: boolean })?.approved === true
      );
      const approvalId = (approvalPart as Record<string, unknown>)?.approval as
        | { id?: string }
        | undefined;
      if (!approvalId?.id) {
        return false;
      }
      if (processedApprovalIdsRef.current.has(approvalId.id)) {
        return false;
      }
      processedApprovalIdsRef.current.add(approvalId.id);
      return true;
    },
    transport: new DefaultChatTransport({
      api: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/chat`,
      fetch: fetchWithErrorHandlers,
      prepareSendMessagesRequest(request) {
        const lastMessage = request.messages.at(-1);
        const isToolApprovalContinuation =
          lastMessage?.role !== "user" ||
          request.messages.some((msg) =>
            msg.parts?.some((part) => {
              const state = (part as { state?: string }).state;
              return (
                state === "approval-responded" || state === "output-denied"
              );
            })
          );

        // Get the latest config values to ensure we always use the most current state
        const latestConfig = getLatestChatConfigRef.current();

        return {
          body: {
            id: request.id,
            ...(isToolApprovalContinuation
              ? { messages: request.messages }
              : { message: lastMessage }),
            selectedChatModel: latestConfig.currentModelId,
            selectedVisibilityType: visibility,
            selectedTools: latestConfig.enabledTools,
            selectedSkills: latestConfig.enabledSkills,
            selectedAgent: latestConfig.selectedAgent,
            ...request.body,
          },
        };
      },
    }),
    onData: (dataPart) => {
      setDataStream((ds) => (ds ? [...ds, dataPart] : []));
    },
    onFinish: () => {
      // 流成功结束：清除重试进度与失败标记。
      setLlmRetryStatus(null);
      setLlmFailed(false);
      mutate(unstable_serialize(getChatHistoryPaginationKey));
      // Title is generated in after() (post-response). Re-fetch after a
      // delay so the sidebar picks up the newly saved title.
      setTimeout(() => {
        mutate(unstable_serialize(getChatHistoryPaginationKey));
      }, 5000);
    },
    onError: (error) => {
      // 持久提示：toast 会很快消失，因此在对话区追加一条常驻的 assistant 消息。
      // 同时清除重试进度、标记失败以显示重试按钮。
      setLlmRetryStatus(null);

      // 游客额度用尽不是「服务繁忙」，也不该显示重试按钮——重试必然再次失败。
      if (isGuestQuotaError(error)) {
        if (setMessagesRef.current) {
          setMessagesRef.current((prev) => [
            ...prev,
            {
              id: generateUUID(),
              role: "assistant",
              parts: [
                { type: "text", text: error.message },
              ] as ChatMessage["parts"],
            },
          ]);
        }
        toast({ type: "error", description: error.message });
        return;
      }

      setLlmFailed(true);
      if (setMessagesRef.current) {
        const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
        const description = isOffline
          ? "网络似乎已断开，请检查连接后重试。"
          : "当前使用人数较多，请稍后再试。";

        setMessagesRef.current((prev) => [
          ...prev,
          {
            id: generateUUID(),
            role: "assistant",
            parts: [
              { type: "text", text: description },
            ] as ChatMessage["parts"],
          },
        ]);
      }

      if (error.message?.includes("AI Gateway requires a valid credit card")) {
        setShowCreditCardAlert(true);
      } else if (error instanceof ChatbotError) {
        toast({ type: "error", description: error.message });
      } else {
        toast({
          type: "error",
          description: error.message || "Oops, an error occurred!",
        });
      }
    },
  });

  // 新一轮请求开始时清除之前的失败标记，避免残留的重试按钮。
  useEffect(() => {
    if (status === "submitted" || status === "streaming") {
      setLlmFailed(false);
    }
  }, [status, setLlmFailed]);

  setMessagesRef.current = setMessages;

  // A newly-created chat already has the live messages managed by useChat.
  // Skip only its first DB hydration so the initial request cannot overwrite
  // an in-flight response. Once the user leaves this chat, it must be allowed
  // to hydrate again when opened from history.
  const skipHydrationChatIdRef = useRef<string | null>(
    isNewChat ? chatId : null
  );

  useEffect(() => {
    if (skipHydrationChatIdRef.current === chatId) {
      return;
    }
    if (chatData?.messages) {
      setMessages(chatData.messages);
    }
  }, [chatId, chatData?.messages, setMessages]);

  const prevChatIdRef = useRef(chatId);
  useEffect(() => {
    if (prevChatIdRef.current !== chatId) {
      if (skipHydrationChatIdRef.current === prevChatIdRef.current) {
        skipHydrationChatIdRef.current = null;
      }
      prevChatIdRef.current = chatId;
      if (isNewChat) {
        skipHydrationChatIdRef.current = chatId;
        setMessages([]);
      }
    }
  }, [chatId, isNewChat, setMessages]);

  useEffect(() => {
    if (chatData && !isNewChat) {
      const cookieModel = document.cookie
        .split("; ")
        .find((row) => row.startsWith("chat-model="))
        ?.split("=")[1];
      if (cookieModel) {
        setCurrentModelId(decodeURIComponent(cookieModel));
      }
    }
  }, [chatData, isNewChat]);

  const hasAppendedQueryRef = useRef(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const query = params.get("query");
    if (query && !hasAppendedQueryRef.current) {
      hasAppendedQueryRef.current = true;
      window.history.replaceState(
        {},
        "",
        `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/chat/${chatId}`
      );
      sendMessage({
        role: "user" as const,
        parts: [{ type: "text", text: query }],
      });
    }
  }, [sendMessage, chatId]);

  useAutoResume({
    autoResume: !isNewChat && !!chatData,
    initialMessages,
    resumeStream,
    setMessages,
    status,
  });

  const isReadonly = isNewChat ? false : (chatData?.isReadonly ?? false);

  const { data: votesData } = useSWR<
    { chatId: number; messageId: number; isUpvoted: boolean }[]
  >(
    !isReadonly && messages.length >= 2
      ? `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/vote?chatId=${chatId}`
      : null,
    fetcher,
    { revalidateOnFocus: false }
  );

  const votes: UIVote[] | undefined = votesData
    ? votesData.map((v) => ({
        chatId: String(v.chatId),
        messageId: String(v.messageId),
        isUpvoted: v.isUpvoted,
      }))
    : undefined;

  const value = useMemo<ActiveChatContextValue>(
    () => ({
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
      visibilityType: visibility,
      isReadonly,
      isLoading: !isNewChat && isLoading,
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
    }),
    [
      chatId,
      messages,
      setMessages,
      sendMessage,
      status,
      stop,
      regenerate,
      addToolApprovalResponse,
      input,
      visibility,
      isReadonly,
      isNewChat,
      isLoading,
      votes,
      currentModelId,
      enabledTools,
      setEnabledTools,
      enabledSkills,
      setEnabledSkills,
      selectedAgent,
      setSelectedAgent,
      showCreditCardAlert,
    ]
  );

  return (
    <ActiveChatContext.Provider value={value}>
      {children}
    </ActiveChatContext.Provider>
  );
}

export function useActiveChat() {
  const context = useContext(ActiveChatContext);
  if (!context) {
    throw new Error("useActiveChat must be used within ActiveChatProvider");
  }
  return context;
}
