export const DEFAULT_CHAT_MODEL = "DeepSeek-V4-Pro";

export const titleModel = {
  id: "DeepSeek-V4-Flash",
  name: "DeepSeek V4 Flash",
  provider: "custom",
  description: "Fast model for title generation",
  gatewayOrder: ["custom"],
};

export type ModelCapabilities = {
  tools: boolean;
  vision: boolean;
  reasoning: boolean;
};

export type ChatModel = {
  id: string;
  name: string;
  provider: string;
  description: string;
  vision?: boolean;
  gatewayOrder?: string[];
  reasoningEffort?: "none" | "minimal" | "low" | "medium" | "high";
};

export const chatModels: ChatModel[] = [
  {
    id: "DeepSeek-V4-Flash",
    name: "DeepSeek V4 Flash",
    provider: "custom",
    description: "Fast DeepSeek V4 model with tool use",
  },
  {
    id: "DeepSeek-V4-Pro",
    name: "DeepSeek V4 Pro",
    provider: "custom",
    description: "High-performance DeepSeek V4 model with tool use",
  },
  {
    id: "GLM-5.2",
    name: "GLM-5.2",
    provider: "custom",
    description: "GLM model with tool use",
  },
  {
    id: "GLM-5.3-Flash",
    name: "GLM-5.3-Flash",
    provider: "custom",
    description: "GLM fast model with tool use",
    vision: true,
  },
  ];

export async function getCapabilities(): Promise<
  Record<string, ModelCapabilities>
> {
  return Object.fromEntries(
    chatModels.map((model) => [
      model.id,
      {
        tools: true,
        vision: model.vision === true,
        reasoning:
          model.reasoningEffort !== undefined &&
          model.reasoningEffort !== "none",
      },
    ])
  );
}

export const isDemo = process.env.IS_DEMO === "1";

type GatewayModel = {
  id: string;
  name: string;
  type?: string;
  tags?: string[];
};

export type GatewayModelWithCapabilities = ChatModel & {
  capabilities: ModelCapabilities;
};

export async function getAllGatewayModels(): Promise<
  GatewayModelWithCapabilities[]
> {
  try {
    const res = await fetch("https://ai-gateway.vercel.sh/v1/models", {
      next: { revalidate: 86_400 },
    });
    if (!res.ok) {
      return [];
    }

    const json = await res.json();
    return (json.data ?? [])
      .filter((m: GatewayModel) => m.type === "language")
      .map((m: GatewayModel) => ({
        id: m.id,
        name: m.name,
        provider: m.id.split("/")[0],
        description: "",
        capabilities: {
          tools: m.tags?.includes("tool-use") ?? false,
          vision: m.tags?.includes("vision") ?? false,
          reasoning: m.tags?.includes("reasoning") ?? false,
        },
      }));
  } catch {
    return [];
  }
}

export function getActiveModels(): ChatModel[] {
  return chatModels;
}

export const allowedModelIds = new Set(chatModels.map((m) => m.id));

export const modelsByProvider = chatModels.reduce(
  (acc, model) => {
    if (!acc[model.provider]) {
      acc[model.provider] = [];
    }
    acc[model.provider].push(model);
    return acc;
  },
  {} as Record<string, ChatModel[]>
);
