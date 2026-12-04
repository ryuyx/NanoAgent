import { customProvider } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { isTestEnvironment } from "../constants";
import { titleModel } from "./models";

// 网关 (newapi 风格) 是 OpenAI 兼容接口，但模型思考内容用
// DeepSeek 风格的 `reasoning_content` 字段返回：
// - @ai-sdk/openai 只读 content/tool_calls/annotations，会静默丢弃
//   reasoning_content，导致思考过程无法显示；且其 file part 处理针对官方
//   OpenAI 格式。
// - @ai-sdk/deepseek 能解析 reasoning_content，但用户消息只支持 text part，
//   会把图片 file part 整个丢弃（视觉模型无法看到图片）。
// - @ai-sdk/openai-compatible 两者兼顾：delta.reasoning_content → reasoning
//   流 (dist L822)，图片 file part → image_url + base64 (dist L153-158)，
//   故用它对接同一网关。
const customGateway = createOpenAICompatible({
  name: "custom",
  baseURL: process.env.CUSTOM_API_BASE_URL ?? "",
  apiKey: process.env.CUSTOM_API_KEY ?? "",
});

export const myProvider = isTestEnvironment
  ? (() => {
      const { chatModel, titleModel } = require("./models.mock");
      return customProvider({
        languageModels: {
          "chat-model": chatModel,
          "title-model": titleModel,
        },
      });
    })()
  : null;

/** Ensure a model endpoint is configured before attempting a real request. */
function assertCustomApiConfigured() {
  if (!(process.env.CUSTOM_API_BASE_URL ?? "").trim()) {
    throw new Error(
      "CUSTOM_API_BASE_URL 未配置：请在环境变量中设置 OpenAI 兼容端点（例如 https://api.example.com/v1）。"
    );
  }
}

export function getLanguageModel(modelId: string) {
  if (isTestEnvironment && myProvider) {
    return myProvider.languageModel(modelId);
  }

  assertCustomApiConfigured();
  return customGateway.chatModel(modelId);
}

export function getTitleModel() {
  if (isTestEnvironment && myProvider) {
    return myProvider.languageModel("title-model");
  }
  assertCustomApiConfigured();
  return customGateway.chatModel(titleModel.id);
}
