"use client";

import type { DataUIPart } from "ai";
import type React from "react";
import { createContext, useContext, useMemo, useState } from "react";
import type { CustomUIDataTypes, LlmRetryStatus, RagRetrievalInfo } from "@/lib/types";

export type RagPreview = { fileId: string; title: string };

export type ActiveSidePanel = "workspace" | null;

type DataStreamContextValue = {
  dataStream: DataUIPart<CustomUIDataTypes>[];
  setDataStream: React.Dispatch<
    React.SetStateAction<DataUIPart<CustomUIDataTypes>[]>
  >;
  ragRetrievalMap: Map<string, RagRetrievalInfo>;
  setRagRetrievalMap: React.Dispatch<
    React.SetStateAction<Map<string, RagRetrievalInfo>>
  >;
  ragPreview: RagPreview | null;
  setRagPreview: React.Dispatch<React.SetStateAction<RagPreview | null>>;
  activeSidePanel: ActiveSidePanel;
  setActiveSidePanel: React.Dispatch<React.SetStateAction<ActiveSidePanel>>;
  workspaceSelectedFile: string | null;
  setWorkspaceSelectedFile: React.Dispatch<
    React.SetStateAction<string | null>
  >;
  llmRetryStatus: LlmRetryStatus | null;
  setLlmRetryStatus: React.Dispatch<
    React.SetStateAction<LlmRetryStatus | null>
  >;
  llmFailed: boolean;
  setLlmFailed: React.Dispatch<React.SetStateAction<boolean>>;
};

const DataStreamContext = createContext<DataStreamContextValue | null>(null);

export function DataStreamProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [dataStream, setDataStream] = useState<DataUIPart<CustomUIDataTypes>[]>(
    []
  );
  const [ragRetrievalMap, setRagRetrievalMap] = useState<
    Map<string, RagRetrievalInfo>
  >(new Map());
  const [ragPreview, setRagPreview] = useState<RagPreview | null>(null);
  const [activeSidePanel, setActiveSidePanel] = useState<ActiveSidePanel>(null);
  const [workspaceSelectedFile, setWorkspaceSelectedFile] = useState<
    string | null
  >(null);
  const [llmRetryStatus, setLlmRetryStatus] = useState<LlmRetryStatus | null>(
    null
  );
  const [llmFailed, setLlmFailed] = useState(false);

  const value = useMemo(
    () => ({
      dataStream,
      setDataStream,
      ragRetrievalMap,
      setRagRetrievalMap,
      ragPreview,
      setRagPreview,
      activeSidePanel,
      setActiveSidePanel,
      workspaceSelectedFile,
      setWorkspaceSelectedFile,
      llmRetryStatus,
      setLlmRetryStatus,
      llmFailed,
      setLlmFailed,
    }),
    [
      dataStream,
      ragRetrievalMap,
      ragPreview,
      activeSidePanel,
      workspaceSelectedFile,
      llmRetryStatus,
      llmFailed,
    ]
  );

  return (
    <DataStreamContext.Provider value={value}>
      {children}
    </DataStreamContext.Provider>
  );
}

export function useDataStream() {
  const context = useContext(DataStreamContext);
  if (!context) {
    throw new Error("useDataStream must be used within a DataStreamProvider");
  }
  return context;
}
