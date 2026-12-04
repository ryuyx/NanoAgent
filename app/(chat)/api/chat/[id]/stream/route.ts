import { auth } from "@/app/(auth)/auth";
import { getChatById, getStreamIdsByChatId } from "@/lib/db/queries";
import { ChatbotError } from "@/lib/errors";
import { getStreamContext } from "../../route";

const resumeHeaders = new Headers({
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache",
  Connection: "keep-alive",
});

/**
 * 断线续传端点（AI SDK DefaultChatTransport 断流重连默认按
 * `${api}/${chatId}/stream` GET，见 use-auto-resume.ts 的 resumeStream）。
 *
 * 数据面：POST /api/chat 的 consumeSseStream 把整条 SSE 写入
 * resumable-stream（进程内缓冲 + Redis 哨兵，缓冲保留 24h）。这里按 chatId
 * 取最新 streamId，resumeExistingStream 从头重放缓冲并继续跟随未完成部分，
 * 客户端 useChat 会据此重建助手消息。
 *
 * 返回语义（客户端 reconnectToStream 已按此处理）：
 * - 204：未配置 Redis / 无该会话的流 / 流已完全结束（内容早已整体落库）。
 *   客户端安静结束恢复流程，回落到展示已落库内容。
 * - 401/403：未登录或会话不属于当前用户。
 * - 200：下发 SSE 流（从头重放，对 useChat 是幂等重建）。
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: chatId } = await params;

  const session = await auth();
  if (!session?.user) {
    return new ChatbotError("unauthorized:chat").toResponse();
  }

  if (!process.env.REDIS_URL) {
    return new Response(null, { status: 204 });
  }

  const chat = await getChatById({ id: chatId });
  if (!chat) {
    return new Response(null, { status: 204 });
  }
  if (chat.userId !== Number(session.user.id)) {
    return new ChatbotError("forbidden:chat").toResponse();
  }

  const streamContext = getStreamContext();
  if (!streamContext) {
    return new Response(null, { status: 204 });
  }

  const streamIds = await getStreamIdsByChatId({ chatId }).catch(() => []);
  const streamId = streamIds.at(-1);
  if (!streamId) {
    return new Response(null, { status: 204 });
  }

  let resumable: ReadableStream<string> | null | undefined;
  try {
    resumable = await streamContext.resumeExistingStream(streamId);
  } catch (_) {
    // Redis 连接等基础设施问题：按"无可恢复流"处理，前端回落到已落库内容。
    return new Response(null, { status: 204 });
  }

  if (resumable == null) {
    // undefined：缓冲不存在（进程重启/过期）；null：流已完全结束。
    // 两者都不该打断客户端——直接 204。
    return new Response(null, { status: 204 });
  }

  // 缓冲内容本身已是 SSE 编码文本，直接透传，切勿再经
  // createUIMessageStreamResponse 二次编码。
  return new Response(resumable, { headers: resumeHeaders });
}
