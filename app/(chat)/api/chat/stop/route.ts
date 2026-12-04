import { z } from "zod";
import { auth } from "@/app/(auth)/auth";
import { abortGeneration } from "@/lib/ai/generation-registry";
import { getChatById } from "@/lib/db/queries";
import { ChatbotError } from "@/lib/errors";

const stopSchema = z.object({ chatId: z.string().uuid() });

/**
 * 显式停止当前会话正在进行中的生成（后台解耦后，stop 按钮不再依赖断开
 * 连接来中止）。幂等：生成已结束/不在本进程时返回 200 + { stopped: false }。
 */
export async function POST(request: Request) {
  let chatId: string;
  try {
    const body = stopSchema.parse(await request.json());
    chatId = body.chatId;
  } catch (err) {
    const cause =
      err instanceof z.ZodError
        ? err.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join("; ")
        : undefined;
    return new ChatbotError("bad_request:api", cause).toResponse();
  }

  const session = await auth();
  if (!session?.user) {
    return new ChatbotError("unauthorized:chat").toResponse();
  }

  const chat = await getChatById({ id: chatId });
  if (!chat || chat.userId !== Number(session.user.id)) {
    return new ChatbotError("forbidden:chat").toResponse();
  }

  const stopped = abortGeneration(chatId);
  return Response.json({ stopped });
}
