import type { Tool, UIMessageStreamWriter } from "ai";
import type { Session } from "next-auth";
import {
  TOOL_METADATA,
  type ToolMetadata,
  type ToolName,
} from "./tool-catalog";

export type { ToolMetadata };

export type ToolFactoryProps = {
  session: Session;
  dataStream: UIMessageStreamWriter;
  modelId: string;
  chatId: string;
  userMessageId?: string;
  userContext?: string;
  activeSkills?: string[];
  /** 当前模型是否具备视觉能力（决定 read 工具能否注入图片）。 */
  supportsVision?: boolean;
  /**
   * 每请求的待注入图片队列：read 工具读到图片时放入，
   * streamText 的 prepareStep 在下一步把它们作为 user message 注入 prompt。
   * 请求结束即丢弃，不持久化。
   */
  pendingImages?: PendingImage[];
};

/** 一张等待通过 prepareStep 注入下一步 prompt 的图片。 */
export type PendingImage = {
  filename: string;
  mediaType: string;
  data: Buffer;
};

export type ToolRegistration<
  TName extends string = string,
  TTool extends Tool = Tool,
> = {
  name: TName;
  metadata: ToolMetadata;
  promptDescription: string;
  factory: (props: ToolFactoryProps) => TTool;
};

export function defineTool<TName extends string, TTool extends Tool>(
  name: TName,
  promptDescription: string,
  factory: (props: ToolFactoryProps) => TTool
): ToolRegistration<TName, TTool> {
  return {
    name,
    metadata: TOOL_METADATA[name as ToolName] ?? {
      label: name,
      description: "",
    },
    promptDescription,
    factory,
  };
}
