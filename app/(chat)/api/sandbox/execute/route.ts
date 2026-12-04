import { auth } from "@/app/(auth)/auth";
import { sandboxManager } from "@/lib/sandbox";
import { logger } from "@/lib/utils/logger";

export const maxDuration = 35;

const MAX_CODE_BYTES = 100_000;
function emitOutputLines(
  text: string,
  enqueue: (obj: { type: string; value: string }) => void
) {
  if (!text) {
    return;
  }

  for (const line of text.split("\n")) {
    const isImage = line.startsWith("data:image/");
    enqueue({
      type: isImage ? "image" : "text",
      value: isImage ? line : `${line}\n`,
    });
  }
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return new Response("Unauthorized", { status: 401 });
  }

  let code: string;
  let chatId: string | undefined;

  try {
    const body = (await request.json()) as {
      code?: unknown;
      chatId?: unknown;
    };
    code = String(body.code ?? "");
    // Validate chatId to prevent path traversal
    chatId =
      typeof body.chatId === "string" && /^[0-9a-f-]{8,36}$/i.test(body.chatId)
        ? body.chatId
        : undefined;
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  if (Buffer.byteLength(code, "utf8") > MAX_CODE_BYTES) {
    return new Response("Code too large", { status: 413 });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let done = false;

      const enqueue = (obj: Record<string, string>) => {
        if (!done) {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(obj)}\n\n`)
          );
        }
      };

      const finish = () => {
        if (!done) {
          done = true;
          controller.close();
        }
      };

      request.signal.addEventListener("abort", finish, { once: true });

      try {
        const t0 = Date.now();
        const result = await sandboxManager.runPython(chatId ?? "default", code);
        logger.info("sandbox-timing", `sandbox execute took ${Date.now() - t0}ms for chat ${chatId}`, { codeLen: code.length, exitCode: result.exitCode });

        if (result.stdout) {
          emitOutputLines(result.stdout, enqueue);
        }

        if (result.stderr) {
          emitOutputLines(result.stderr, enqueue);
        }

        enqueue({
          type: "status",
          value: result.exitCode === 0 ? "completed" : "failed",
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        enqueue({ type: "text", value: `${message}\n` });
        enqueue({ type: "status", value: "failed" });
      } finally {
        finish();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
