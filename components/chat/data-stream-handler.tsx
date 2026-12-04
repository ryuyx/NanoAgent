"use client";

import { useEffect } from "react";
import { useSWRConfig } from "swr";
import { unstable_serialize } from "swr/infinite";
import { initialArtifactData, useArtifact } from "@/hooks/use-artifact";
import { artifactDefinitions } from "./artifact";
import { useDataStream } from "./data-stream-provider";
import { getChatHistoryPaginationKey } from "./sidebar-history";

export function DataStreamHandler() {
  const {
    dataStream,
    setDataStream,
    setRagRetrievalMap,
    setLlmRetryStatus,
    setLlmFailed,
  } = useDataStream();
  const { mutate } = useSWRConfig();

  const { artifact, setArtifact, setMetadata } = useArtifact();

  useEffect(() => {
    if (!dataStream?.length) {
      return;
    }

    const newDeltas = dataStream.slice();
    setDataStream([]);

    for (const delta of newDeltas) {
      if (delta.type === "data-chat-title") {
        mutate(unstable_serialize(getChatHistoryPaginationKey));
        continue;
      }

      if (delta.type === "data-rag-retrieval") {
        setRagRetrievalMap((prev) => {
          const next = new Map(prev);
          next.set(delta.data.userMessageId, delta.data);
          return next;
        });
        continue;
      }

      // 后端正在退避重试：清除失败标记、更新重试进度。
      if (delta.type === "data-llm-retry") {
        setLlmFailed(false);
        setLlmRetryStatus(delta.data);
        continue;
      }

      const artifactDefinition = artifactDefinitions.find(
        (currentArtifactDefinition) =>
          currentArtifactDefinition.kind === artifact.kind
      );

      if (artifactDefinition?.onStreamPart) {
        artifactDefinition.onStreamPart({
          streamPart: delta,
          setArtifact,
          setMetadata,
        });
      }

      setArtifact((draftArtifact) => {
        if (!draftArtifact) {
          return { ...initialArtifactData, status: "streaming" };
        }

        // 兼容：部分服务端实现可能会发不同的结束事件名
        const finishTypes = new Set([
          "data-finish",
          "data-done",
          "data-end",
          "finish",
        ]);

        switch (delta.type) {
          case "data-id":
            return {
              ...draftArtifact,
              documentId: delta.data,
              status: "streaming",
            };

          case "data-title":
            return {
              ...draftArtifact,
              title: delta.data,
              status: "streaming",
            };

          case "data-kind":
            return {
              ...draftArtifact,
              kind: delta.data,
              status: "streaming",
            };

          case "data-clear":
            setMetadata(null);
            return {
              ...draftArtifact,
              content: "",
              status: "streaming",
            };

          default: {
            if (finishTypes.has(delta.type)) {
              return {
                ...draftArtifact,
                status: "idle",
              };
            }
            return draftArtifact;
          }
        }
      });
    }
  }, [
    dataStream,
    setArtifact,
    setMetadata,
    artifact,
    setDataStream,
    mutate,
    setRagRetrievalMap,
    setLlmRetryStatus,
    setLlmFailed,
  ]);

  return null;
}
