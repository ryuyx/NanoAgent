import { writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import Papa from "papaparse";
import { read, utils } from "xlsx";
import { z } from "zod";

import { auth } from "@/app/(auth)/auth";
import { isS3StorageEnabled } from "@/lib/storage/config";
import { writeWorkspaceFile } from "@/lib/storage/workspace";
import type { FilePreview } from "@/lib/types";
import { logger } from "@/lib/utils/logger";

const ALLOWED_FILE_TYPES = [
  "image/jpeg",
  "image/png",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "text/csv",
  "application/csv",
  "text/plain",
  "text/markdown",
  "text/x-markdown",
  "application/octet-stream",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.ms-powerpoint",
  "application/pdf",
  "text/html",
  "text/x-html",
  "application/acad",
  "application/dxf",
  "image/vnd.dxf",
  "application/x-autocad",
];

/** Extensions that are always allowed regardless of reported MIME type */
const ALLOWED_EXTENSIONS = new Set([
  ".txt",
  ".md",
  ".markdown",
  ".html",
  ".htm",
  ".dwg",
  ".dxf",
]);
const MAX_UPLOAD_SIZE = 1024 * 1024 * 1024;

const FileSchema = z.object({
  file: z
    .instanceof(Blob)
    .refine((file) => ALLOWED_FILE_TYPES.includes(file.type), {
      message:
        "File type should be JPEG, PNG, Excel (.xlsx, .xls), CSV, TXT, Markdown, PowerPoint (.pptx, .ppt), PDF, or HTML",
    }),
});

const PREVIEW_ROWS = 5;
const MAX_PREVIEW_SIZE = 5 * 1024 * 1024;

/** Infer a MIME type from the filename extension when a browser reports an empty one. */
function inferContentType(name: string, reported: string): string {
  if (reported.trim()) {
    return reported;
  }
  const ext = path.extname(name).toLowerCase();
  const map: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
    ".md": "text/markdown; charset=utf-8",
    ".markdown": "text/markdown; charset=utf-8",
    ".csv": "text/csv; charset=utf-8",
    ".dwg": "application/acad",
    ".dxf": "application/dxf",
  };
  return map[ext] ?? "application/octet-stream";
}

function parsePreview(
  buffer: ArrayBuffer,
  contentType: string
): FilePreview | undefined {
  try {
    if (contentType === "text/csv" || contentType === "application/csv") {
      const text = new TextDecoder().decode(buffer);
      const result = Papa.parse<Record<string, unknown>>(text, {
        header: true,
        skipEmptyLines: true,
        preview: PREVIEW_ROWS + 1,
      });
      const allRows = result.data as Record<string, unknown>[];
      const columns = result.meta.fields ?? [];
      return {
        columns,
        rows: allRows.slice(0, PREVIEW_ROWS),
        totalRows: allRows.length,
      };
    }

    if (
      contentType ===
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
      contentType === "application/vnd.ms-excel"
    ) {
      const workbook = read(buffer, { type: "array" });
      const sheetName = workbook.SheetNames[0];
      if (!sheetName) {
        return undefined;
      }
      const sheet = workbook.Sheets[sheetName];
      const rows = utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: "",
      });
      const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
      return {
        columns,
        rows: rows.slice(0, PREVIEW_ROWS),
        totalRows: rows.length,
      };
    }
  } catch {
    // preview parsing is best-effort — don't fail the upload
  }
  return undefined;
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  const session = await auth();

  if (!session) {
    logger.warn("upload", "Upload rejected: unauthorized");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (request.body === null) {
    logger.warn("upload", "Upload rejected: empty request body");
    return new Response("Request body is empty", { status: 400 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file") as Blob;

    if (!file) {
      logger.warn("upload", "Upload rejected: no file in form data");
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }

    if (file.size > MAX_UPLOAD_SIZE) {
      logger.warn("upload", "Upload rejected: file too large", {
        size: file.size,
        maxSize: MAX_UPLOAD_SIZE,
      });
      return NextResponse.json(
        { error: `File size should be less than ${MAX_UPLOAD_SIZE / (1024 * 1024)}MB` },
        { status: 400 }
      );
    }

    const filename = (formData.get("file") as File).name;
    const ext = path.extname(filename).toLowerCase();
    const allowedByExtension = ALLOWED_EXTENSIONS.has(ext);

    if (!allowedByExtension) {
      const validatedFile = FileSchema.safeParse({ file });

      if (!validatedFile.success) {
        const errorMessage = validatedFile.error.errors
          .map((error) => error.message)
          .join(", ");

        logger.warn("upload", "Upload rejected: file type not allowed", {
          filename,
          contentType: file.type,
          size: file.size,
        });

        return NextResponse.json({ error: errorMessage }, { status: 400 });
      }
    }
    const safeName = filename.replace(/[^\u4e00-\u9fa5a-zA-Z0-9._\- ]/g, "_");
    const chatId = formData.get("chatId");
    // Validate chatId to prevent path traversal: only UUID-like strings allowed
    const safeChatId =
      typeof chatId === "string" && /^[0-9a-f-]{8,36}$/i.test(chatId)
        ? chatId
        : undefined;

    logger.info("upload", "Upload started", {
      filename: safeName,
      chatId: safeChatId,
      size: file.size,
      contentType: file.type,
    });
    const fileBuffer = await file.arrayBuffer();

    const preview =
      file.size <= MAX_PREVIEW_SIZE
        ? parsePreview(fileBuffer, file.type)
        : undefined;

    if (safeChatId) {
      await writeWorkspaceFile(
        safeChatId,
        safeName,
        new Uint8Array(fileBuffer),
        inferContentType(safeName, file.type)
      );
    } else {
      const uploadsDir = path.join(process.cwd(), "public", "workspace");
      await writeFile(path.join(uploadsDir, safeName), Buffer.from(fileBuffer));
    }

    const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    const url = safeChatId
      ? `${base}/workspace/${safeChatId}/${safeName}`
      : `${base}/workspace/${safeName}`;

    logger.info("upload", "Upload completed", {
      filename: safeName,
      chatId: safeChatId,
      size: file.size,
      storage: safeChatId && isS3StorageEnabled() ? "s3" : "local",
      durationMs: Date.now() - startedAt,
    });

    return NextResponse.json({
      url,
      pathname: safeName,
      contentType: inferContentType(safeName, file.type),
      preview,
    });
  } catch (err) {
    logger.error("upload", "Upload failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to process request",
      },
      { status: 500 }
    );
  }
}
