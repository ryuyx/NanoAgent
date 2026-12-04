import type { NextRequest } from "next/server";
import {
  contentTypeFromPath,
  readWorkspaceFile,
} from "@/lib/storage/workspace";

/**
 * Runtime file server for `/workspace/...` assets.
 *
 * Files under `public/workspace` are created at RUNTIME (user uploads, sandbox
 * outputs). Next.js only serves files that exist in `public/` at build time, so
 * after `next build` these runtime files 404 via static serving. This route
 * reads them from disk on each request so they are always available.
 */

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path: segments } = await params;

  // Decode each segment and reject any path traversal attempts.
  const decoded = segments.map((s) => decodeURIComponent(s));
  if (decoded.some((s) => s === ".." || s === "." || s.includes("\0"))) {
    return new Response("Not found", { status: 404 });
  }

  const [chatId, ...fileSegments] = decoded;
  if (!chatId || fileSegments.length === 0) {
    return new Response("Not found", { status: 404 });
  }

  const filePath = fileSegments.join("/");
  const file = await readWorkspaceFile(chatId, filePath);
  if (!file) {
    return new Response("Not found", { status: 404 });
  }

  // Extension first: sandbox back-sync may persist objects without a
  // contentType, in which case S3 reports a generic `application/octet-stream`
  // that browsers refuse to render inline (blank iframe / forced download).
  const contentType =
    contentTypeFromPath(filePath) ??
    (file.contentType?.trim() || undefined) ??
    "application/octet-stream";

  // Stream the bytes and omit a manual Content-Length so Next.js emits a
  // correct chunked response — avoids a truncated body that surfaces as
  // "200 but Failed to load response data" for large HTML files.
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(file.body);
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "no-cache",
    },
  });
}
