// @vercel/functions replaced with local fallbacks for non-Vercel deployments
import path from "node:path";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateId,
  generateText,
  type OnFinishEvent,
  stepCountIs,
  streamText,
  type ToolSet,
} from "ai";
import { after } from "next/server";
import { createResumableStreamContext } from "resumable-stream";
import { z } from "zod";
import { auth, type UserType } from "@/app/(auth)/auth";
import { GUEST_MESSAGE_LIMIT, isGuest } from "@/lib/auth/guest";
import { getClientIp } from "@/lib/request-ip";
import { getAgentPersona } from "@/lib/ai/agents/prompts";
import { getAgentMeta, getKnownAgentIds } from "@/lib/ai/agents/registry";
import { resolveEntitlements } from "@/lib/ai/entitlements";
import {
  abortGeneration,
  registerGeneration,
  unregisterGeneration,
} from "@/lib/ai/generation-registry";
import {
  formatSummaryContext,
  generateConversationSummary,
} from "@/lib/ai/memory-summary";
import { applySlidingWindow } from "@/lib/ai/memory-window";
import {
  allowedModelIds,
  chatModels,
  DEFAULT_CHAT_MODEL,
  getCapabilities,
} from "@/lib/ai/models";
import {
  imageAnalysisPrompt,
  type RequestHints,
  systemPrompt,
  tableImageAnalysisPrompt,
} from "@/lib/ai/prompts";
import { getLanguageModel } from "@/lib/ai/providers";
import { delay, LLM_MAX_RETRIES, shouldRetry } from "@/lib/ai/retry";
import {
  getActiveSkillInstructions,
  getKnownSkillNames,
} from "@/lib/ai/skills/loader";
import type {
  PendingImage,
  ToolFactoryProps,
  ToolRegistration,
} from "@/lib/ai/tools/tool-definitions";
import {
  ALL_TOOL_NAMES,
  BUILTIN_TOOL_NAMES,
  type ToolName,
  toolRegistry,
} from "@/lib/ai/tools/tool-registry";
import { isProductionEnvironment } from "@/lib/constants";
import {
  createStreamId,
  deleteChatById,
  getChatById,
  getMessageCountByUserId,
  getMessagesByChatId,
  getTotalUserMessageCountByUserId,
  saveChat,
  saveMessages,
  updateChatTitleById,
  updateMessage,
} from "@/lib/db/queries";
import type { DBMessage } from "@/lib/db/schema";
import { ChatbotError } from "@/lib/errors";
import { checkIpRateLimit } from "@/lib/ratelimit";
import { isSandboxConfigured } from "@/lib/sandbox";
import { readWorkspaceFile } from "@/lib/storage/workspace";
import type { ChatMessage } from "@/lib/types";
import { convertToUIMessages, generateUUID } from "@/lib/utils";
import { logger } from "@/lib/utils/logger";
import { generateTitleFromUserMessage } from "../../actions";
import { type PostRequestBody, postRequestBodySchema } from "./schema";

export const maxDuration = 60;

// 模块级单例：createResumableStreamContext 每次调用都会创建一对 Redis
// pub/sub 连接（subscriber + publisher），按请求创建会泄漏连接。单例在首次
// 使用时初始化，之后所有请求（含 [id]/stream 恢复端点）复用同一对连接。
let streamContextInstance: ReturnType<
  typeof createResumableStreamContext
> | null;

function getStreamContext() {
  if (streamContextInstance !== undefined) {
    return streamContextInstance;
  }
  try {
    streamContextInstance = createResumableStreamContext({ waitUntil: after });
  } catch (_) {
    streamContextInstance = null;
  }
  return streamContextInstance;
}

export { getStreamContext };

function hasVisibleAssistantText(
  messages: Array<{
    role: string;
    parts?: Array<{ type: string; text?: string }>;
  }>
) {
  return messages.some((message) => {
    if (message.role !== "assistant") {
      return false;
    }

    return (message.parts ?? []).some((part) => {
      if (part.type !== "text") {
        return false;
      }

      const text = (part.text ?? "").trim();
      if (!text) {
        return false;
      }

      // Hidden in UI: file-context helper blocks and PPT marker placeholders.
      if (text.startsWith("[File:")) {
        return false;
      }
      if (text.includes("[PPT:")) {
        return false;
      }

      return true;
    });
  });
}

/**
 * Some persisted tool parts (e.g. an answered `tool-question` from before the
 * id was normalized on save) carry an `approval` object without a valid `id`.
 * convertToModelMessages emits a `tool-approval-request` whenever part.approval
 * is present and needs approval.id to be a non-empty string, otherwise the
 * request fails the ModelMessage[] schema. Normalize the id to the stable
 * toolCallId so any legacy row is repaired here rather than crashing the prompt.
 */
function normalizeApprovalIds(
  messages: Array<{ parts?: Record<string, unknown>[] }>
): void {
  for (const message of messages) {
    for (const part of message.parts ?? []) {
      const approval = part.approval;
      if (
        approval &&
        typeof approval === "object" &&
        (approval as { id?: unknown }).id == null
      ) {
        (approval as { id: string }).id = String(part.toolCallId ?? "");
      }
    }
  }
}

/**
 * 修复落库后 `input` 不可用的 tool part（type === "tool-*" / "dynamic-tool"）。
 * 模型流式输出的工具调用若未通过输入校验（schema 不符 / 未知工具名），SDK 会
 * 保留 rawInput 但丢弃 input 后持久化。重放历史时该 assistant tool-call 会
 * 序列化出 arguments: undefined，OpenAI 兼容网关会以
 * "Assistant tool call ***.arguments must be a JSON object" 400 拒绝，
 * 且因历史固定携带该消息，每次重试/重新生成都会失败，会话被永久卡死。
 * 处理策略：input 缺失时从 rawInput 回填（回填后是合法 JSON 对象即可重放）；
 * 两者都不可用时返回 null，由调用方剔除该 part（UIMessage 的 tool part 同时
 * 携带调用与结果，剔除即一并移除）。
 */
function repairToolPartInput<T>(part: T): T | null {
  const p = part as Record<string, unknown>;
  const type = typeof p.type === "string" ? p.type : "";
  if (type !== "dynamic-tool" && !type.startsWith("tool-")) {
    return part;
  }
  const isPlainObject = (v: unknown): v is Record<string, unknown> =>
    Boolean(v) && typeof v === "object" && !Array.isArray(v);
  if (isPlainObject(p.input)) {
    return part;
  }
  if (isPlainObject(p.rawInput)) {
    return { ...p, input: p.rawInput } as unknown as T;
  }
  return null;
}

const MAX_TOOL_STEPS = 100;

/**
 * 剔除 "孤立的 tool-call"：一个 assistant 消息里的 tool-call 只有当整段历史里
 * 存在同 toolCallId 的 tool-result 时才保留。中断/崩溃产生的残缺 tool-call
 * （无 result）会被移除，避免把孤立 tool-call 发给仅支持 tool-call→tool-result
 * 严格配对的网关时被 400 拒绝 → 反复 "Oops"。
 * 返回新数组，不改动原消息对象（ModelMessage 的 content 视为只读，避免类型冲突）。
 */
function stripOrphanedToolCalls<T extends { role: string; content: unknown }>(
  messages: T[]
): T[] {
  const toolResultIds = new Set<string>();
  for (const message of messages) {
    if (!Array.isArray(message.content)) continue;
    // 兼容 providerExecuted 工具：其结果内联在同一条 assistant 消息里而不是
    // 单独 tool 角色消息，因此 tool-result 也可能出现在 assistant content 中。
    for (const content of message.content) {
      const c = content as { type?: string; toolCallId?: string };
      if (c.type === "tool-result" && c.toolCallId) {
        toolResultIds.add(c.toolCallId);
      }
    }
  }

  return messages.map((message) => {
    if (message.role !== "assistant" || !Array.isArray(message.content)) {
      return message;
    }
    const content = message.content.filter((part) => {
      const c = part as { type?: string; toolCallId?: string };
      if (c.type === "tool-call" && c.toolCallId) {
        return toolResultIds.has(c.toolCallId);
      }
      return true;
    });
    return { ...message, content };
  });
}

/**
 * 推断本轮流式生成结束 / 中断的原因，用于排查"突然中断"。
 * 依据 AI SDK onFinish 事件里的 finishReason / steps 数量 / rawFinishReason。
 */
/**
 * 把底层 streamText 错误映射为用户可见的错误文案。供前端可见的退避重试
 * 循环（toUIMessageStream onError）使用。
 */
function mapErrorText(error: unknown): string {
  if (
    error instanceof Error &&
    error.message?.includes(
      "AI Gateway requires a valid credit card on file to service requests"
    )
  ) {
    return "AI Gateway requires a valid credit card on file to service requests. Please visit https://vercel.com/d?to=%2F%5Bteam%5D%2F~%2Fai%3Fmodal%3Dadd-credit-card to add a card and unlock your free credits.";
  }
  if (error instanceof Error && error.message?.includes("abort")) {
    return "请求已中断。";
  }
  return "Oops, an error occurred!";
}

function inferStreamStopReason(event: OnFinishEvent): string {
  const steps = event.steps?.length ?? 0;
  const fr = event.finishReason;
  switch (fr) {
    case "length":
      return "达到输出 token 上限 (finishReason=length)";
    case "error":
      return "LLM 接口返回错误 (finishReason=error)";
    case "content-filter":
      return "输出被内容过滤 (finishReason=content-filter)";
    default: {
      if (steps >= MAX_TOOL_STEPS) {
        return `工具调用达到上限 (stopWhen=${MAX_TOOL_STEPS}, ${steps} steps)`;
      }
      if (fr === "stop") {
        return "正常结束 (finishReason=stop)";
      }
      return `其他/工具调用中结束 (finishReason=${fr ?? "unknown"}, steps=${steps})`;
    }
  }
}

function buildTools(
  registry: readonly ToolRegistration[],
  enabledTools: ToolName[] | undefined,
  props: ToolFactoryProps
): ToolSet {
  const tools: Record<string, unknown> = {};
  for (const { name, factory } of registry) {
    if (enabledTools && !enabledTools.includes(name as ToolName)) {
      continue;
    }
    tools[name] = factory(props);
  }
  return tools as ToolSet;
}

export async function POST(request: Request) {
  let requestBody: PostRequestBody;

  try {
    const json = await request.json();
    requestBody = postRequestBodySchema.parse(json);
  } catch (err) {
    const cause =
      err instanceof z.ZodError
        ? err.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join("; ")
        : err instanceof Error
          ? err.message
          : undefined;
    return new ChatbotError("bad_request:api", cause).toResponse();
  }

  try {
    const {
      id,
      message,
      messages,
      selectedChatModel,
      selectedVisibilityType,
      selectedTools,
      selectedSkills,
      selectedAgent,
    } = requestBody;

    // 生成终止与连接生命周期解耦：客户端断开（关网页/刷新）不再取消生成，
    // LLM 在后台继续跑完并由 onFinish 整体落库；显式停止改走
    // POST /api/chat/stop（stop 按钮 → 该端点 → abortGeneration）。
    const abortController = new AbortController();
    const abortSignal = abortController.signal;

    const session = await auth();

    if (!session?.user) {
      return new ChatbotError("unauthorized:chat").toResponse();
    }

    // Guests get a lifetime allowance rather than an hourly one. Enforced here
    // (not in the role row) so an admin editing the `guest` role cannot raise
    // it. Uses `>=`: the 11th message is refused when the limit is 10.
    if (isGuest(session.user)) {
      const used = await getTotalUserMessageCountByUserId({
        id: Number(session.user.id),
      });
      if (used >= GUEST_MESSAGE_LIMIT) {
        return new ChatbotError("rate_limit:guest").toResponse();
      }
    }

    const chatModel = allowedModelIds.has(selectedChatModel)
      ? selectedChatModel
      : DEFAULT_CHAT_MODEL;

    const ip = getClientIp(request.headers);
    await checkIpRateLimit(ip);

    const roles: UserType[] = session.user.roles ?? [];
    const knownSkills = getKnownSkillNames();
    const entitlements = await resolveEntitlements(roles, [...knownSkills]);

    const messageCount = await getMessageCountByUserId({
      id: Number(session.user.id),
      differenceInHours: 1,
    });

    if (messageCount > entitlements.maxMessagesPerHour) {
      return new ChatbotError("rate_limit:chat").toResponse();
    }

    const isToolApprovalFlow = Boolean(messages);

    let chat = await getChatById({ id });
    let messagesFromDb: DBMessage[] = [];
    let titlePromise: Promise<string> | null = null;

    if (chat) {
      if (chat.userId !== Number(session.user.id)) {
        return new ChatbotError("forbidden:chat").toResponse();
      }
      messagesFromDb = await getMessagesByChatId({ id: chat.id });
    } else if (message?.role === "user") {
      await saveChat({
        id,
        userId: Number(session.user.id),
        title:
          message.parts[0].type === "text"
            ? message.parts[0].text.slice(0, 100)
            : "New Chat",
        visibility: selectedVisibilityType,
      });
      // 重新获取刚创建的 chat，以便后续保存消息
      chat = await getChatById({ id });
      titlePromise = generateTitleFromUserMessage({ message });
    }

    let uiMessages: ChatMessage[];

    if (isToolApprovalFlow && messages) {
      const dbMessages = convertToUIMessages(messagesFromDb);
      const approvalStates = new Map(
        messages.flatMap(
          (m) =>
            m.parts
              ?.filter(
                (p: Record<string, unknown>) =>
                  p.state === "approval-responded" ||
                  p.state === "output-denied"
              )
              .map((p: Record<string, unknown>) => [
                String(p.toolCallId ?? ""),
                p,
              ]) ?? []
        )
      );
      uiMessages = dbMessages.map((msg) => ({
        ...msg,
        parts: msg.parts.map((part) => {
          if (
            "toolCallId" in part &&
            approvalStates.has(String(part.toolCallId))
          ) {
            return { ...part, ...approvalStates.get(String(part.toolCallId)) };
          }
          return part;
        }),
      })) as ChatMessage[];
    } else {
      uiMessages = [
        ...convertToUIMessages(messagesFromDb),
        message as ChatMessage,
      ];
    }

    // 滑动窗口必须在 convertToModelMessages 之前执行：modelMessages 一经
    // 生成便不再重算，此处裁剪才能真正作用于发给模型的请求。裁剪点始终落
    // 在用户消息边界，不会拆散 tool-call/tool-result 配对。
    let summaryContext = "";
    if (chat) {
      const windowed = applySlidingWindow(uiMessages);
      const droppedCount = uiMessages.length - windowed.keep.length;
      if (droppedCount > 0) {
        const droppedMessages = uiMessages.slice(0, droppedCount);
        const droppedText = droppedMessages
          .filter((m) => m.role !== "system")
          .map((m) => {
            const text = m.parts
              ?.filter((p) => p.type === "text")
              .map((p) => (p as { type: "text"; text: string }).text)
              .join(" ");
            return `${m.role}: ${text ?? ""}`;
          })
          .join("\n");

        try {
          const summary = await generateConversationSummary(droppedText);
          summaryContext = formatSummaryContext(summary);
        } catch {
          // summary failure is non-fatal
          summaryContext = "";
        }

        uiMessages = windowed.keep as ChatMessage[];
        logger.info("memory", "Sliding window applied", {
          dropped: droppedCount,
          kept: windowed.keep.length,
          truncatedTokens: windowed.truncated,
        });
      }
    }

    const longitude = undefined;
    const latitude = undefined;
    const city = undefined;
    const country = undefined;

    const requestHints: RequestHints = {
      longitude,
      latitude,
      city,
      country,
    };

    if (message?.role === "user" && chat) {
      await saveMessages({
        messages: [
          {
            chatId: chat.id,
            id: message.id,
            role: "user",
            parts: message.parts,
            attachments: [],
            createdAt: new Date(),
          },
        ],
      });
    }

    const modelConfig = chatModels.find((m) => m.id === chatModel);
    const modelCapabilities = await getCapabilities();
    const capabilities = modelCapabilities[chatModel];
    const isReasoningModel = capabilities?.reasoning === true;
    const supportsTools = capabilities?.tools === true;
    const supportsVision = capabilities?.vision === true;

    // read 工具读到的图片暂存在此队列，streamText 的 prepareStep 在下一步
    // 把它们作为合成 user message 注入 prompt（网关只把 user message 的
    // file part 转成 image_url，tool result 是纯文本无法承载视觉输入）。
    // 每请求独立，请求结束即丢弃，不写入持久化历史。
    const pendingImages: PendingImage[] = [];

    // Permission control: the user's roles determine which tools and skills
    // they may use. The selected sets from the client are the user's per-chat
    // preference, but they are ALWAYS intersected with the union of their
    // roles' entitlements here on the server, which is the hard security
    // boundary. A client cannot escalate by sending a wider selection.
    const roleAllowedTools = new Set(entitlements.allowedTools);
    const roleAllowedSkills = new Set(entitlements.allowedSkills);

    // Builtin tools (executePython, read/write/edit, runShell, question,
    // skill, ...) are always-on baseline capabilities and are never stored in
    // a role's allowedTools, so they must not be gated by role entitlements.
    // Only configurable tools (webSearch, retrieveKnowledge) are restricted.
    const isBuiltinAllowed = (name: string) =>
      BUILTIN_TOOL_NAMES.includes(name as ToolName) ||
      roleAllowedTools.has(name as ToolName);

    // 智能体（预设 persona）：选中已知模板时注入 persona，并以其配置的
    // 允许工具/技能集为准（覆盖用户勾选），否则沿用用户勾选。
    const knownAgentIds = getKnownAgentIds();
    const agentMeta =
      selectedAgent && knownAgentIds.has(selectedAgent)
        ? getAgentMeta(selectedAgent)
        : undefined;

    let activeTools: ToolName[] =
      isReasoningModel && !supportsTools
        ? []
        : agentMeta?.allowedTools
          ? agentMeta.allowedTools.filter(isBuiltinAllowed)
          : selectedTools
            ? ALL_TOOL_NAMES.filter(
                (name) =>
                  (BUILTIN_TOOL_NAMES.includes(name as ToolName) ||
                    selectedTools.includes(name)) &&
                  isBuiltinAllowed(name)
              )
            : [...ALL_TOOL_NAMES].filter((name) => isBuiltinAllowed(name));

    const activeSkills: string[] = (
      agentMeta?.allowedSkills ??
      selectedSkills ??
      []
    )
      .filter((name) => knownSkills.has(name))
      .filter((name) => roleAllowedSkills.has(name));

    logger.info("chat", "权限过滤后的工具列表:", {
      roles,
      allowedTools: entitlements.allowedTools,
      allowedSkills: entitlements.allowedSkills,
      tools: activeTools,
      activeSkills,
    });

    // The skill tool is only useful when at least one skill is enabled for
    // this chat. Remove it otherwise so the model doesn't attempt to call it.
    if (activeSkills.length === 0) {
      activeTools = activeTools.filter((name) => name !== "skill");
    }

    logger.info("chat", "启用的工具列表:", {
      tools: activeTools,
      activeSkills,
    });

    // Skill files are provisioned into /skills/ on first sandbox use (see
    // SandboxManager.ensureSkills); here we only inject the metadata
    // instructions into the prompt.
    const SKILL_FILE_TOOLS: ReadonlySet<ToolName> = new Set<ToolName>([
      "executePython",
      "runShell",
      "read",
    ]);
    const canReadSkillFiles =
      isSandboxConfigured() &&
      activeTools.some((name) => SKILL_FILE_TOOLS.has(name));
    const skillsContext = getActiveSkillInstructions(
      activeSkills,
      canReadSkillFiles
    );

    // 智能体（预设 persona）：仅在选中了已知模板时注入。
    const agentPersona = agentMeta ? getAgentPersona(selectedAgent) : null;

    // Reasoning/thinking parts are UI-only evidence of the model's internal
    // chain of thought. They must NOT be replayed to the provider on later
    // requests (DeepSeek-style APIs reject reasoning_content in input, and the
    // content just bloats the prompt), so they are stripped here before
    // convertToModelMessages. Persisted reasoning still renders in history.
    const stripReasoningParts = (parts: ChatMessage["parts"]) =>
      parts.filter(
        (p) => p.type !== "reasoning" && !p.type.startsWith("reasoning-")
      );

    // 读取侧兜底：修复/剔除历史里 input 不可用的 tool part，保证重放请求
    // 永远是合法 prompt（详见 repairToolPartInput 注释）。
    const sanitizeToolParts = (parts: ChatMessage["parts"]) =>
      parts.flatMap((p) => {
        const repaired = repairToolPartInput(p);
        return repaired ? [repaired] : [];
      });

    // For non-vision models, replace image file parts with a text notice so
    // the model at least knows an image was attached even though it can't see it.
    const filteredMessages = supportsVision
      ? (uiMessages.map((m) => ({
          ...m,
          parts: sanitizeToolParts(stripReasoningParts(m.parts)),
        })) as typeof uiMessages)
      : (uiMessages.map((m) => ({
          ...m,
          parts: sanitizeToolParts(stripReasoningParts(m.parts)).flatMap(
            (p) => {
              if (p.type === "file") {
                const mediaType = (p as { mediaType?: string }).mediaType ?? "";
                if (mediaType.startsWith("image/")) {
                  const filename =
                    (p as { filename?: string; name?: string }).filename ??
                    (p as { name?: string }).name ??
                    "image";
                  return [
                    {
                      type: "text" as const,
                      text: `[图片附件: ${filename}（当前模型不支持视觉，无法查看图片内容）]`,
                    },
                  ];
                }
              }
              return [p];
            }
          ),
        })) as typeof uiMessages);

    // Repairs any legacy tool-approval part that was persisted without an id
    // (e.g. an answered tool-question saved before id normalization) so that
    // convertToModelMessages emits a schema-valid tool-approval-request.
    normalizeApprovalIds(
      filteredMessages as Array<{ parts?: Record<string, unknown>[] }>
    );
    // ignoreIncompleteToolCalls：LLM 中途失败时可能持久化残缺的 tool part
    // （state=input-streaming/input-available、没有配对的 tool-result）。重试
    // 会原样重放这些历史消息，OpenAI 兼容端点会因 tool-call 缺 tool-result
    // 直接 400，重试同样失败。这里过滤掉残缺 part，保证重试能重建合法 prompt。
    const convertedModelMessages = await convertToModelMessages(
      filteredMessages,
      { ignoreIncompleteToolCalls: true }
    );

    // Inject question tool answers BEFORE stripOrphanedToolCalls. At this point
    // an approval-responded question part emits tool-call + tool-approval-* but
    // NO tool-result, so stripping first would remove the question tool-call as
    // "orphaned" and turn the injected answer into an orphan tool message —
    // invalid OpenAI history that the gateway upstream rejects with 400
    // ("'None' has no attribute 'items'") on every retry.
    if (isToolApprovalFlow) {
      const existingToolResultIds = new Set(
        convertedModelMessages.flatMap((m) =>
          m.role === "tool"
            ? m.content
                .filter((c) => c.type === "tool-result")
                .map((c) => c.toolCallId)
            : []
        )
      );
      for (const msg of uiMessages) {
        if (msg.role !== "assistant") {
          continue;
        }
        for (const part of (msg.parts ?? []) as Record<string, unknown>[]) {
          if (
            part.type === "tool-question" &&
            "state" in part &&
            part.state === "approval-responded" &&
            "approval" in part &&
            (part.approval as { approved?: boolean; reason?: string })?.approved
          ) {
            const toolCallId = String(part.toolCallId ?? "");
            if (existingToolResultIds.has(toolCallId)) {
              continue;
            }
            const reason = String(
              (part.approval as { reason?: string }).reason ?? ""
            );
            const inputObj = part.input as Record<string, unknown> | undefined;
            const inputHeader = String(inputObj?.header ?? "");

            let answerText = `User's decision on "${inputHeader}":`;
            try {
              const answers = JSON.parse(reason) as string[][];
              const questions =
                (inputObj?.questions as Array<{ question: string }>) ?? [];
              for (let i = 0; i < answers.length; i++) {
                const qText = questions[i]?.question ?? `Q${i + 1}`;
                answerText += `\n- ${qText}: ${answers[i].join(", ") || "No answer"}`;
              }
            } catch {
              answerText += `\n${reason}`;
            }

            // Insert directly after the assistant message carrying the
            // tool-call (and its approval-response message) so tool-call →
            // tool-result stay adjacent even when the answered question sits
            // mid-history. Skip when the call itself is absent (already
            // pruned), otherwise the result would dangle as an orphan.
            const callMsgIndex = convertedModelMessages.findIndex(
              (m) =>
                m.role === "assistant" &&
                Array.isArray(m.content) &&
                m.content.some(
                  (c) => c.type === "tool-call" && c.toolCallId === toolCallId
                )
            );
            if (callMsgIndex === -1) {
              continue;
            }
            let insertIndex = callMsgIndex + 1;
            if (convertedModelMessages[insertIndex]?.role === "tool") {
              insertIndex += 1;
            }
            convertedModelMessages.splice(insertIndex, 0, {
              role: "tool" as const,
              content: [
                {
                  type: "tool-result" as const,
                  toolCallId,
                  toolName: "question",
                  output: { type: "text" as const, value: answerText },
                },
              ],
            } as typeof convertedModelMessages extends Array<infer T>
              ? T
              : never);
          }
        }
      }
    }

    const modelMessages = stripOrphanedToolCalls(convertedModelMessages);

    // If a question tool has already been answered in this conversation,
    // exclude it from active tools to prevent the LLM from re-asking.
    const shouldExcludeQuestion =
      isToolApprovalFlow &&
      uiMessages.some((m) =>
        m.parts?.some(
          (p: Record<string, unknown>) =>
            p.type === "tool-question" &&
            p.state === "approval-responded" &&
            (p.approval as { approved?: boolean })?.approved
        )
      );

    if (shouldExcludeQuestion) {
      activeTools = activeTools.filter((t) => t !== "question");
    }

    // For vision-capable models, replace local image URL strings with inline
    // binary Buffers so the SDK serializes them as base64 to the provider
    // rather than forwarding a server-local path the provider cannot access.
    if (supportsVision) {
      for (const msg of modelMessages) {
        if (!Array.isArray(msg.content)) {
          continue;
        }
        for (const [i, cont] of msg.content.entries()) {
          // After convertToModelMessages, image file-UI-parts become
          // { type: "file", mediaType: "image/...", data: "/workspace/..." }
          const part = cont as {
            type: string;
            data?: unknown;
            mediaType?: string;
          };
          if (part.type !== "file") {
            continue;
          }
          const mediaType = part.mediaType ?? "";
          if (!mediaType.startsWith("image/")) {
            continue;
          }
          const data = part.data;
          if (typeof data !== "string") {
            continue;
          }
          let urlPath = data.startsWith("http")
            ? (() => {
                try {
                  return new URL(data).pathname;
                } catch {
                  return data;
                }
              })()
            : data;
          // Strip base path prefix (e.g. "/demo") if present so the path
          // always starts with "/workspace/".
          const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
          if (basePath && urlPath.startsWith(basePath)) {
            urlPath = urlPath.slice(basePath.length);
          }
          if (!urlPath.startsWith("/workspace/")) {
            continue;
          }
          const relativeFilePath = urlPath.slice("/workspace/".length);
          try {
            const parts = relativeFilePath.split("/");
            const filePath =
              parts[0] === id ? parts.slice(1).join("/") : relativeFilePath;
            const workspaceFile = await readWorkspaceFile(id, filePath);
            if (!workspaceFile) {
              logger.warn("chat", "vision: workspace image read failed", {
                chatId: id,
                filePath,
              });
              continue;
            }
            // Replace the string path with a Buffer; the SDK treats Uint8Array
            // (which Buffer extends) as raw bytes and encodes it as base64 in
            // the outgoing API request — no URL fetch is attempted.
            (msg.content[i] as Record<string, unknown>).data = Buffer.from(
              workspaceFile.body
            );
          } catch (err) {
            logger.warn("chat", "vision: image inline error", {
              chatId: id,
              relativeFilePath,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }
      }
    }

    // 图片自动分析功能：如果用户上传了图片，先分析图片内容
    let imageAnalysisContext = "";
    // 标记用户是否需要生成文档（用于控制是否启用 artifacts 工具）
    let needsArtifactGeneration = false;

    // 提取用户查询文本用于意图检测
    const userQueryText =
      message?.role === "user"
        ? message.parts
            .filter((p) => {
              if (p.type !== "text") {
                return false;
              }
              const textPart = p as { type: "text"; text: string };
              return !textPart.text.startsWith("[File:");
            })
            .map((p) => (p as { type: "text"; text: string }).text)
            .join(" ")
            .toLowerCase()
        : "";

    // 检测用户是否有生成文档的需求（无论是否有图片上传）
    const isTableRelated =
      userQueryText.includes("表格") ||
      userQueryText.includes("table") ||
      userQueryText.includes("html") ||
      userQueryText.includes("样式") ||
      userQueryText.includes("优化") ||
      userQueryText.includes("美化");

    needsArtifactGeneration =
      isTableRelated ||
      userQueryText.includes("生成") ||
      userQueryText.includes("创建") ||
      userQueryText.includes("文档") ||
      userQueryText.includes("document") ||
      userQueryText.includes("代码") ||
      userQueryText.includes("code") ||
      userQueryText.includes("脚本") ||
      userQueryText.includes("script") ||
      userQueryText.includes("写") ||
      userQueryText.includes("write") ||
      userQueryText.includes("制作") ||
      userQueryText.includes("make") ||
      userQueryText.includes("build");

    if (supportsVision && message?.role === "user") {
      // 从消息中提取图片文件信息
      const imageFiles: Array<{
        name: string;
        url: string;
        mediaType?: string;
      }> = [];
      const imageExtensions = new Set([".png", ".jpg", ".jpeg"]);

      for (const part of message.parts) {
        if (part.type === "text") {
          const fileMatch = part.text.match(/^\[File: ([^\]]+)\]$/);

          if (fileMatch) {
            const fileName = fileMatch[1];
            // 仅处理图片扩展名，避免把 PDF/Excel/CSV 等二进制文件误当作图片发给视觉模型
            const ext = path.extname(fileName).toLowerCase();
            if (!imageExtensions.has(ext)) {
              continue;
            }
            imageFiles.push({
              name: fileName,
              url: `/workspace/${fileName}`,
            });
          }
        } else if (part.type === "file") {
          // file 类型 part（当前多模态输入的上传格式）：mediaType 已表明是
          // 图片，无需扩展名校验，且透传真实 mediaType（webp/gif 等不能误标
          // 为 image/png）。预分析请求不带 tools，可绕开网关对
          // tool_choice=auto 请求的视觉缺陷通道（图片会丢失，模型幻觉）。
          const mediaType = (part as { mediaType?: string }).mediaType ?? "";
          if (!mediaType.startsWith("image/")) {
            continue;
          }
          let url = (part as { url?: string }).url ?? "";
          // 上传 API 返回的 URL 带 NEXT_PUBLIC_BASE_PATH 前缀（如 /demo），
          // 需剥离后才能匹配 /workspace/。
          const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
          if (basePath && url.startsWith(basePath)) {
            url = url.slice(basePath.length);
          }
          if (!url.startsWith("/workspace/")) {
            continue;
          }
          imageFiles.push({
            name: (part as { filename?: string }).filename ?? "image",
            url,
            mediaType,
          });
        }
      }

      if (imageFiles.length > 0) {
        try {
          // 根据需求选择提示词
          const analysisPrompt = isTableRelated
            ? tableImageAnalysisPrompt
            : imageAnalysisPrompt;

          // 构建图片分析的消息内容
          type ContentPart =
            | { type: "text"; text: string }
            | { type: "file"; data: Buffer; mediaType: string };

          const imageContent: ContentPart[] = [
            { type: "text", text: analysisPrompt },
          ];

          // 读取每个图片文件并添加到内容中
          for (const imageFile of imageFiles) {
            try {
              const urlPath = imageFile.url.startsWith("http")
                ? new URL(imageFile.url).pathname
                : imageFile.url;

              if (urlPath.startsWith("/workspace/")) {
                // 提取相对路径（去掉开头的 /workspace/）
                const relativePath = urlPath.slice("/workspace/".length);
                const parts = relativePath.split("/");
                const filePath =
                  parts[0] === id ? parts.slice(1).join("/") : relativePath;
                const workspaceFile = await readWorkspaceFile(id, filePath);
                if (!workspaceFile) continue;
                // file 类型 part 透传的 mediaType 最准确；旧版 [File:] 文本
                // 格式没有 mediaType，回退到扩展名推导。
                const ext = path.extname(filePath).toLowerCase();
                const mediaType =
                  imageFile.mediaType ??
                  (ext === ".jpg" || ext === ".jpeg"
                    ? "image/jpeg"
                    : "image/png");

                imageContent.push({
                  type: "file",
                  data: Buffer.from(workspaceFile.body),
                  mediaType,
                });
              }
            } catch (fileError) {
              logger.error(
                "pictureAnalysis",
                `读取图片失败 ${imageFile.name}: ${fileError}`
              );
            }
          }

          // 如果有成功读取的图片，调用模型分析
          if (imageContent.length > 1) {
            logger.info(
              "pictureAnalysis",
              `[图片分析] 提示词类型: ${isTableRelated ? "表格提取" : "通用分析"}`
            );
            logger.info(
              "pictureAnalysis",
              `[图片分析] 开始分析 ${imageContent.length - 1} 张图片，使用模型: ${chatModel}`
            );

            const analysisResult = await generateText({
              model: getLanguageModel(chatModel),
              messages: [
                {
                  role: "user",
                  content: imageContent,
                },
              ],
              abortSignal,
            });

            logger.info(
              "pictureAnalysis",
              `[图片分析] 分析完成，结果长度: ${analysisResult.text?.length || 0}`
            );
            logger.info(
              "pictureAnalysis",
              `[图片分析] 分析结果预览: ${analysisResult.text?.substring(0, 200)}...`
            );

            if (analysisResult.text) {
              const artifactInstruction = needsArtifactGeneration
                ? `

**重要提醒【必须遵守】**：
- 用户明确要求生成文档/代码/HTML/表格，你可以直接在聊天中输出生成的结果
- 对于代码/文档/表格内容，直接在聊天中输出`
                : `

**重要提醒【必须遵守】**：
- 用户只是询问关于图片内容的问题，请直接在聊天中回答
- 对于普通的问答需求，直接在聊天中回复即可`;

              imageAnalysisContext = `

用户上传的图片内容分析如下：
${analysisResult.text}

请结合以上图片分析结果和用户的具体问题来回答。${artifactInstruction}`;
              logger.info("pictureAnalysis", "[图片分析] 成功生成分析上下文");
            } else {
              logger.warn("pictureAnalysis", "[图片分析] 警告: 分析结果为空");
            }
          } else {
            logger.warn(
              "pictureAnalysis",
              "[图片分析] 警告: 没有成功读取任何图片文件"
            );
          }
        } catch (error) {
          // 图片分析失败不阻塞主流程
          logger.error("pictureAnalysis", "图片分析失败:", error);
        }
      }
    }

    let toolLimitReached = false;

    const stream = createUIMessageStream({
      originalMessages: isToolApprovalFlow ? uiMessages : undefined,
      execute: async ({ writer: dataStream }) => {
        // 注册进 stop 注册表：stop 按钮 / 删除会话 通过 /api/chat/stop 或
        // DELETE /api/chat 触发 abort；onFinish 中注销。断开连接不会走到这里。
        if (chat) {
          registerGeneration(chat.id, abortController);
        }

        // 前端可见的退避重试：这里禁用 SDK 内置重试（maxRetries: 0），改为
        // 显式循环。仅在"尚未产生任何可见输出"时、且错误可重试（5xx/429 等）
        // 才重试；每次重试前写入 data-llm-retry UI part，前端据此显示
        // "正在重试 n/N…"。abort、网关扣费、非重试错误立即终止。
        const streamTextOptions = async () =>
          streamText({
            model: getLanguageModel(chatModel),
            maxRetries: 0,
            system: await systemPrompt({
              requestHints,
              supportsTools,
              imageAnalysisContext,
              skillsContext,
              needsArtifactGeneration,
              summaryContext,
              agentPersona: agentPersona ?? undefined,
            }),
            messages: modelMessages,
            // 图片视觉注入：read 工具读到 /workspace 图片后把 Buffer 放入
            // pendingImages 队列；这里在进入下一步 LLM 请求前把队列中的图片
            // 作为合成 user message 追加到 prompt 末尾（保持 tool_call →
            // tool-result 相邻性），网关将其序列化为 image_url base64，模型
            // 即真实看到图片。注入只影响该步骤的出站 prompt，不写持久化历史。
            prepareStep: ({ messages: stepMessages }) => {
              if (pendingImages.length === 0) {
                return {};
              }
              const images = pendingImages.splice(0, pendingImages.length);
              return {
                messages: [
                  ...stepMessages,
                  {
                    role: "user" as const,
                    content: [
                      {
                        type: "text" as const,
                        text: "[系统注入] 你在上一步工具调用中请求查看的图片如下，请基于图像内容继续：",
                      },
                      ...images.map((image) => ({
                        type: "file" as const,
                        data: image.data,
                        mediaType: image.mediaType,
                        filename: image.filename,
                      })),
                    ],
                  },
                ],
              };
            },
            stopWhen: stepCountIs(MAX_TOOL_STEPS),
            // 与连接解耦的后台生成 signal：仅显式 stop（按钮/删除会话）会
            // 触发 abort，客户端断开不再取消 LLM 请求
            abortSignal,
            onAbort: async ({ steps }) => {
              logger.warn("chat", "stream aborted (explicit stop)", {
                chatId: id,
                model: chatModel,
                userMessageId: message?.id,
                stepsCompleted: steps.length,
              });
            },
            onFinish: async (event) => {
              if ((event.steps?.length ?? 0) >= MAX_TOOL_STEPS) {
                toolLimitReached = true;
              }

              logger.info("chat", "stream finished", {
                chatId: id,
                model: chatModel,
                userMessageId: message?.id,
                stopReason: inferStreamStopReason(event),
                finishReason: event.finishReason ?? null,
                rawFinishReason: event.rawFinishReason ?? null,
                steps: event.steps?.length ?? 0,
                totalTokens: event.totalUsage?.totalTokens ?? null,
              });
            },
            experimental_activeTools:
              isReasoningModel && !supportsTools ? [] : activeTools,
            providerOptions: {
              ...(modelConfig?.gatewayOrder && {
                gateway: { order: modelConfig.gatewayOrder },
              }),
              ...(modelConfig?.reasoningEffort && {
                custom: { reasoningEffort: modelConfig.reasoningEffort },
              }),
            },
            tools: buildTools(toolRegistry, activeTools, {
              session,
              dataStream,
              modelId: chatModel,
              chatId: id,
              userMessageId: message?.id,
              activeSkills,
              supportsVision,
              pendingImages,
              userContext: (() => {
                const seen = new Set<string>();
                const parts: string[] = [];
                for (const m of uiMessages) {
                  if (m.role !== "user") {
                    continue;
                  }
                  for (const p of m.parts ?? []) {
                    if (p.type !== "text") {
                      continue;
                    }
                    const text = (p as { type: "text"; text: string }).text;
                    if (!text.startsWith("[File:")) {
                      continue;
                    }
                    if (!seen.has(text)) {
                      seen.add(text);
                      parts.push(text);
                    }
                  }
                }
                return parts.length > 0 ? parts.join("\n") : undefined;
              })(),
            }),
            experimental_telemetry: {
              isEnabled: isProductionEnvironment,
              functionId: "stream-text",
            },
          });

        helpWriteEventLoop: for (
          let attempt = 0;
          attempt <= LLM_MAX_RETRIES;
          attempt++
        ) {
          // 捕获最近一次失败的错误，用于 onError 映射与重试判定。
          let lastError: unknown;
          let forwardedAny = false;

          const result = await streamTextOptions();
          const uiStream = result.toUIMessageStream({
            sendReasoning: true,
            // 把未映射的原始错误捕获出来，同时仍映射 errorText。
            onError: (error) => {
              lastError = error;
              return mapErrorText(error);
            },
          });

          for await (const chunk of uiStream) {
            if (chunk.type === "error") {
              // 已产生过可见输出（工具调用/文本等）→ 无法安全重试，直接结束。
              if (forwardedAny) {
                dataStream.write(chunk);
                break helpWriteEventLoop;
              }

              // 判断是否值得退避重试。
              if (attempt >= LLM_MAX_RETRIES || abortSignal.aborted) {
                dataStream.write(chunk);
                break helpWriteEventLoop;
              }
              const decision = shouldRetry(lastError, attempt);
              if (!decision.retry) {
                dataStream.write(chunk);
                break helpWriteEventLoop;
              }

              logger.warn("chat", "LLM retry with backoff", {
                chatId: id,
                model: chatModel,
                attempt: attempt + 1,
                maxAttempts: LLM_MAX_RETRIES + 1,
                waitMs: decision.waitMs,
              });

              // 通知前端"正在重试"。
              dataStream.write({
                type: "data-llm-retry",
                data: {
                  attempt: attempt + 1,
                  maxAttempts: LLM_MAX_RETRIES + 1,
                  waitMs: decision.waitMs,
                },
              });

              await delay(decision.waitMs, abortSignal);
              continue helpWriteEventLoop;
            }

            forwardedAny = true;
            dataStream.write(chunk as Parameters<typeof dataStream.write>[0]);
          }

          break;
        }
      },
      generateId: generateUUID,
      onFinish: async ({ messages: finishedMessages }) => {
        // 生成收尾（无论正常结束还是 abort/出错）：从 stop 注册表注销。
        if (chat) {
          unregisterGeneration(chat.id);
        }

        if (!chat) {
          return;
        }

        let messagesToPersist = [...finishedMessages];

        // 中断/崩溃/显式停止产生的残缺工具调用：tool-call 已经流式写出但从未
        // 产出 tool-result（state 停留在 input-streaming/input-available）。
        // 这类 part 若不清理就会落库，一旦重放会让网关看到
        // "有 tool-call 无 tool-result" 而 400 拒绝，会话被永久卡死。
        // 注意：UIMessage 中工具 part 的类型是 "tool-<name>"（如 tool-runShell、
        // tool-question）或 "dynamic-tool"，而不是流 chunk 的 "tool-call"；
        // 此前只匹配 "tool-call" 导致清理从未命中（存量 bug，stop 后残缺
        // part 照样落库）。这里按 state 判定，并放行 tool-question——它靠
        // input-available 状态在历史里渲染问答 UI，剔除会让已发出的问题
        // 从界面上消失、无法作答。
        const isIncompleteToolCall = (p: { type?: string; state?: string }) => {
          if (p.state !== "input-streaming" && p.state !== "input-available") {
            return false;
          }
          return (
            p.type === "dynamic-tool" ||
            (p.type?.startsWith("tool-") ?? false) && p.type !== "tool-question"
          );
        };

        messagesToPersist = messagesToPersist.map((message) => {
          let changed = false;
          const parts = [...(message.parts ?? [])].flatMap((p) => {
            if (isIncompleteToolCall(p as { type?: string; state?: string })) {
              changed = true;
              return [];
            }
            // repairToolPartInput 未变化时返回同一引用，据此检测回填类修复
            //（长度不变），避免修复结果被丢弃、坏数据继续落库。
            const repaired = repairToolPartInput(p);
            if (repaired !== p) {
              changed = true;
            }
            return repaired ? [repaired] : [];
          });
          return changed ? { ...message, parts } : message;
        });

        if (toolLimitReached) {
          messagesToPersist.push({
            id: generateUUID(),
            role: "assistant",
            parts: [
              {
                type: "text",
                text: `已达工具调用次数上限（${MAX_TOOL_STEPS} 次）。本轮自动停止继续调用工具。如果你还需要进一步处理，可以直接告诉我下一步想做什么。`,
              },
            ],
          });
        } else if (!hasVisibleAssistantText(messagesToPersist)) {
          // 模型繁忙未生成可见回答时，把兜底提示写入原有的空 assistant
          // 消息（复用其 id），避免同时渲染"一条空消息 + 一条提示"两条自动
          // 回复。仅当该消息除了 text/step-start 外没有任何其他 part（即
          // 不含 tool 调用、reasoning 等证据）时才原地覆盖 parts，否则保留
          // 原消息并追加一条提示。注意每条流式消息都自带 step-start 结构
          // part，不能算作有意义内容。
          const BUSY_NOTICE =
            "当前使用的人数较多，模型可能没有生成可见的回答。请尝试重新发送消息或稍后再试。";
          const hasMeaningfulParts = (m: (typeof messagesToPersist)[number]) =>
            (m.parts ?? []).some(
              (p) => p.type !== "text" && p.type !== "step-start"
            );
          const emptyIndex = messagesToPersist.findLastIndex(
            (m) =>
              m.role === "assistant" &&
              !hasVisibleAssistantText([m]) &&
              !hasMeaningfulParts(m)
          );
          if (emptyIndex >= 0) {
            messagesToPersist = messagesToPersist.map((m, index) =>
              index === emptyIndex
                ? {
                    ...m,
                    parts: [{ type: "text" as const, text: BUSY_NOTICE }],
                  }
                : m
            );
          } else {
            messagesToPersist.push({
              id: generateUUID(),
              role: "assistant",
              parts: [{ type: "text" as const, text: BUSY_NOTICE }],
            });
          }
        }

        if (isToolApprovalFlow) {
          for (const finishedMsg of messagesToPersist) {
            const existingMsg = uiMessages.find((m) => m.id === finishedMsg.id);
            // Clear approval state from persisted question tool parts so they
            // do not trigger approval flows on subsequent requests.
            const cleanedParts = finishedMsg.parts.map((p) => {
              const p_ = p as Record<string, unknown>;
              if (p_.type === "tool-question" && "state" in p_) {
                const { approval, ...rest } = p_;
                rest.state = "output-available";
                // Keep approval's approved & reason so the UI can render
                // the user's answers from history. Replace the original
                // id with a stable, non-empty value (the toolCallId) so
                // that convertToModelMessages on a later request emits a
                // schema-valid tool-approval-request (approvalId must be a
                // string, not undefined). Re-triggering of the client
                // approval flow is prevented by the "output-available" state
                // above, not by the id.
                if (approval && typeof approval === "object") {
                  rest.approval = {
                    ...(approval as Record<string, unknown>),
                    id: String(p_.toolCallId ?? ""),
                  };
                }
                return rest;
              }
              return p;
            });
            if (existingMsg) {
              await updateMessage({
                id: finishedMsg.id,
                parts: cleanedParts,
              });
            } else {
              await saveMessages({
                messages: [
                  {
                    id: finishedMsg.id,
                    role: finishedMsg.role,
                    parts: cleanedParts,
                    createdAt: new Date(),
                    attachments: [],
                    chatId: chat.id,
                  },
                ],
              });
            }
          }
        } else if (messagesToPersist.length > 0) {
          await saveMessages({
            messages: messagesToPersist.map((currentMessage) => ({
              id: currentMessage.id,
              role: currentMessage.role,
              parts: currentMessage.parts,
              createdAt: new Date(),
              attachments: [],
              chatId: chat.id,
            })),
          });
        }
      },
      onError: (error) => {
        // 兜底：仅当 execute 内部抛出（而非按 chunk 写入的错误块）时触发。
        return mapErrorText(error);
      },
    });

    if (titlePromise && chat) {
      after(async () => {
        try {
          const title = await Promise.race([
            titlePromise,
            new Promise<null>((resolve) =>
              setTimeout(() => resolve(null), 15_000)
            ),
          ]);
          if (title) {
            await updateChatTitleById({ chatId: chat.id, title });
          }
        } catch {
          // title generation failed - non-fatal
        }
      });
    }

    return createUIMessageStreamResponse({
      stream,
      async consumeSseStream({ stream: sseStream }) {
        try {
          const streamContext = getStreamContext();
          if (streamContext && process.env.REDIS_URL) {
            const streamId = generateId();
            if (chat) {
              await createStreamId({ streamId, chatId: chat.id });
            }
            // createNewResumableStream 内部 reader 会持续读取整条流并缓存
            // （与监听者无关），即断线后的后台消费者；sentinel 保留 24h，
            // 断线续传端点按 streamId 从中恢复。
            await streamContext.createNewResumableStream(
              streamId,
              () => sseStream
            );
          } else {
            // 无 Redis：tee 出的第二条分支若无人读取，整条 pipe 链会在
            // 背压上停摆，导致生成结束后 onFinish 的 flush 永远不触发、
            // 内容无法落库。这里立即启动后台抽水（读掉丢弃），保证链路
            // 流动到收尾。客户端断开后该循环仍继续，正是后台完成的载体。
            (async () => {
              const reader = sseStream.getReader();
              try {
                while (true) {
                  const { done } = await reader.read();
                  if (done) {
                    break;
                  }
                }
              } catch {
                // 后台抽水失败无需处理。
              } finally {
                reader.releaseLock();
              }
            })().catch(() => {
              // 后台抽水失败无需处理。
            });
          }
        } catch (_) {
          /* non-critical */
        }
      },
    });
  } catch (error) {
    const vercelId = request.headers.get("x-vercel-id");

    if (error instanceof ChatbotError) {
      return error.toResponse();
    }

    if (
      error instanceof Error &&
      error.message?.includes(
        "AI Gateway requires a valid credit card on file to service requests"
      )
    ) {
      return new ChatbotError("bad_request:activate_gateway").toResponse();
    }

    logger.error("chat", "Unhandled error in chat API", {
      error: error instanceof Error ? error.message : String(error),
      vercelId,
    });
    return new ChatbotError("offline:chat").toResponse();
  }
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");

  if (!id) {
    return new ChatbotError("bad_request:api").toResponse();
  }

  const session = await auth();

  if (!session?.user) {
    return new ChatbotError("unauthorized:chat").toResponse();
  }

  const chat = await getChatById({ id });

  if (chat?.userId !== Number(session.user.id)) {
    return new ChatbotError("forbidden:chat").toResponse();
  }

  // 删除会话时，若该会话仍有后台生成在跑，先中止，避免 onFinish 把消息
  // 写进一个刚被删除的会话。
  abortGeneration(id);

  const deletedChat = await deleteChatById({ id });

  return Response.json(deletedChat, { status: 200 });
}
