"use client";

import type { UseChatHelpers } from "@ai-sdk/react";
import { useEffect, useRef } from "react";
import { useDataStream } from "@/components/chat/data-stream-provider";
import type { ChatMessage } from "@/lib/types";

export type UseAutoResumeParams = {
  autoResume: boolean;
  initialMessages: ChatMessage[];
  resumeStream: UseChatHelpers<ChatMessage>["resumeStream"];
  setMessages: UseChatHelpers<ChatMessage>["setMessages"];
  /** useChat 当前状态：为避免对同一悬空 user 消息无限重放，仅在 ready 时恢复一次。 */
  status: UseChatHelpers<ChatMessage>["status"];
};

export function useAutoResume({
  autoResume,
  initialMessages,
  resumeStream,
  setMessages,
  status,
}: UseAutoResumeParams) {
  const { dataStream } = useDataStream();
  // 一次会话内最多自动恢复一次。若上一次自动恢复失败（没有落库 assistant 回复，
  // 最后一条仍是 user 消息），后续重新渲染也不会再次重放，从而打破 "Oops" 死循环。
  // 当切换到不同会话（最后一条消息 id 变化）时重置，允许在新会话里合法恢复一次。
  const didAutoResumeRef = useRef(false);
  const lastMessageIdRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    const lastId = initialMessages.at(-1)?.id;
    if (lastId !== lastMessageIdRef.current) {
      lastMessageIdRef.current = lastId;
      didAutoResumeRef.current = false;
    }
  }, [initialMessages]);

  useEffect(() => {
    if (!autoResume) {
      return;
    }
    if (status !== "ready") {
      return;
    }
    if (didAutoResumeRef.current) {
      return;
    }

    const mostRecentMessage = initialMessages.at(-1);

    if (mostRecentMessage?.role === "user") {
      didAutoResumeRef.current = true;
      resumeStream();
    }
  }, [autoResume, initialMessages.at, resumeStream, status]);

  useEffect(() => {
    if (!dataStream) {
      return;
    }
    if (dataStream.length === 0) {
      return;
    }

    const dataPart = dataStream[0];

    if (dataPart.type === "data-appendMessage") {
      const message = JSON.parse(dataPart.data);
      setMessages([...initialMessages, message]);
    }
  }, [dataStream, initialMessages, setMessages]);
}
