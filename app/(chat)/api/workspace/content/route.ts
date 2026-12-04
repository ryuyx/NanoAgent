import { normalize } from "node:path";
import { type NextRequest, NextResponse } from "next/server";
import { readWorkspaceFile } from "@/lib/storage/workspace";

const MAX_BYTES = 500 * 1024;
class ValidationError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function validateChatId(chatId: string | null): string {
  if (!chatId || typeof chatId !== "string" || !chatId.trim()) {
    throw new ValidationError("Missing chatId parameter", 400);
  }
  if (chatId.includes("..") || chatId.includes("/")) {
    throw new ValidationError("Invalid chatId", 400);
  }
  return chatId.trim();
}

function validateFilePath(file: string | null): string {
  if (!file || typeof file !== "string" || !file.trim()) {
    throw new ValidationError("Missing file parameter", 400);
  }
  if (file.includes("..")) {
    throw new ValidationError("Invalid file parameter", 400);
  }
  const normalized = normalize(file)
    .replace(/^[/\\]+/, "")
    .replace(/\\/g, "/");
  if (!normalized) {
    throw new ValidationError("Invalid file parameter", 400);
  }
  return normalized;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const chatId = validateChatId(searchParams.get("chatId"));
    const file = validateFilePath(searchParams.get("file"));

    const workspaceFile = await readWorkspaceFile(chatId, file);
    if (!workspaceFile) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    const truncated = workspaceFile.size > MAX_BYTES;
    const content = new TextDecoder().decode(workspaceFile.body);
    const sliced = truncated ? content.slice(0, MAX_BYTES) : content;

    const headers: Record<string, string> = {
      "Cache-Control": "no-store",
      "Content-Type": "text/plain; charset=utf-8",
    };
    if (truncated) {
      headers["x-truncated"] = "true";
    }

    return new NextResponse(sliced, { headers });
  } catch (err: unknown) {
    if (err instanceof ValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
