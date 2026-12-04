import { normalize } from "node:path";
import { type NextRequest, NextResponse } from "next/server";
import { deleteWorkspaceFile } from "@/lib/storage/workspace";

function validValue(value: unknown): value is string {
  return typeof value === "string" && Boolean(value.trim());
}

export async function DELETE(request: NextRequest) {
  try {
    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null) {
      return NextResponse.json(
        { error: "Invalid request body" },
        { status: 400 }
      );
    }

    const { chatId, file } = body as { chatId?: unknown; file?: unknown };
    if (
      !validValue(chatId) ||
      !validValue(file) ||
      chatId.includes("/") ||
      chatId.includes("..") ||
      file.includes("..")
    ) {
      return NextResponse.json({ error: "Invalid file path" }, { status: 400 });
    }

    const normalized = normalize(file)
      .replace(/^[/\\]+/, "")
      .replace(/\\/g, "/");
    if (!normalized) {
      return NextResponse.json({ error: "Invalid file path" }, { status: 400 });
    }

    await deleteWorkspaceFile(chatId.trim(), normalized);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Unable to delete file" },
      { status: 500 }
    );
  }
}