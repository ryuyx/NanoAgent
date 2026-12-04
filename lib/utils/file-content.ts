/**
 * 文件内容读取工具
 * 用于在服务端读取用户上传的文件内容
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import Papa from "papaparse";
import { read, utils } from "xlsx";

// Maximum characters to read from a file to prevent context overflow
const MAX_FILE_CONTENT_LENGTH = 50_000;
// Maximum total size for all attachments combined
const MAX_TOTAL_ATTACHMENTS_SIZE = 100_000;

export interface FileContent {
  name: string;
  type: string;
  url: string;
  content?: string;
  preview?: {
    columns: string[];
    rows: Record<string, unknown>[];
    totalRows: number;
  };
  error?: string;
  size?: number;
}

/**
 * 从URL提取本地文件路径
 */
function extractLocalPath(url: string): string | null {
  // 处理 /workspace/... 路径
  if (url.startsWith("/workspace/")) {
    return path.join(process.cwd(), "public", decodeURIComponent(url));
  }
  // 处理完整URL，提取路径部分
  try {
    const urlObj = new URL(url);
    if (urlObj.pathname.startsWith("/workspace/")) {
      return path.join(
        process.cwd(),
        "public",
        decodeURIComponent(urlObj.pathname)
      );
    }
  } catch {
    // 不是有效URL，忽略
  }
  return null;
}

/**
 * 读取文本文件内容
 */
async function readTextFile(filePath: string): Promise<string> {
  const buffer = await readFile(filePath);
  return new TextDecoder("utf-8", { fatal: false }).decode(buffer);
}

/**
 * 解析CSV文件
 */
function parseCSV(buffer: ArrayBuffer, maxRows = 100): FileContent["preview"] {
  const text = new TextDecoder().decode(buffer);
  const result = Papa.parse<Record<string, unknown>>(text, {
    header: true,
    skipEmptyLines: true,
  });
  const allRows = result.data as Record<string, unknown>[];
  const columns = result.meta.fields ?? [];
  return {
    columns,
    rows: allRows.slice(0, maxRows),
    totalRows: allRows.length,
  };
}

/**
 * 解析Excel文件
 */
function parseExcel(
  buffer: ArrayBuffer,
  maxRows = 100
): FileContent["preview"] {
  const workbook = read(buffer, { type: "array" });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error("No sheet found in Excel file");
  }
  const sheet = workbook.Sheets[sheetName];
  const rows = utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: "",
  });
  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
  return {
    columns,
    rows: rows.slice(0, maxRows) as Record<string, unknown>[],
    totalRows: rows.length,
  };
}

/**
 * 读取文件内容
 */
export async function readFileContent(
  name: string,
  type: string,
  url: string
): Promise<FileContent> {
  const filePath = extractLocalPath(url);

  if (!filePath) {
    return {
      name,
      type,
      url,
      error: "无法解析文件路径",
    };
  }

  try {
    const buffer = await readFile(filePath);
    const fileSize = buffer.byteLength;

    // 文本文件直接读取内容
    if (type.startsWith("text/")) {
      const content = await readTextFile(filePath);
      const truncatedContent = content.slice(0, MAX_FILE_CONTENT_LENGTH);
      return {
        name,
        type,
        url,
        content: truncatedContent,
        size: fileSize,
      };
    }

    // CSV文件解析为表格数据
    if (type === "text/csv" || type === "application/csv") {
      const preview = parseCSV(buffer);
      // 同时提供原始内容（限制大小）
      const content = new TextDecoder().decode(buffer);
      const truncatedContent = content.slice(0, MAX_FILE_CONTENT_LENGTH);
      return {
        name,
        type,
        url,
        content: truncatedContent,
        preview,
        size: fileSize,
      };
    }

    // Excel文件解析为表格数据
    if (
      type ===
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
      type === "application/vnd.ms-excel"
    ) {
      const preview = parseExcel(buffer);
      return {
        name,
        type,
        url,
        preview,
        size: fileSize,
      };
    }

    // 图片等其他类型
    return {
      name,
      type,
      url,
      size: fileSize,
    };
  } catch (error) {
    console.error(`[FileContent] Failed to read file ${name}:`, error);
    return {
      name,
      type,
      url,
      error: error instanceof Error ? error.message : "读取文件失败",
    };
  }
}

/**
 * 从userContext字符串中解析文件信息并读取内容
 */
export async function parseAndReadAttachments(
  userContext?: string
): Promise<FileContent[]> {
  if (!userContext) {
    return [];
  }

  const files: Array<{ name: string; type: string; url: string }> = [];

  // 解析 [File: name] 格式
  const fileBlocks = userContext.split(/(?=\[File:)/);

  for (const block of fileBlocks) {
    const nameMatch = block.match(/^\[File: ([^\]]+)\]$/);

    if (nameMatch) {
      files.push({
        name: nameMatch[1].trim(),
        type: "application/octet-stream",
        url: `/workspace/${nameMatch[1].trim()}`,
      });
    }
  }

  // 并行读取所有文件
  const contents = await Promise.all(
    files.map((f) => readFileContent(f.name, f.type, f.url))
  );

  return contents;
}

/**
 * 将文件内容格式化为AI可读的文本
 */
export function formatFileContentsForAI(files: FileContent[]): string {
  if (files.length === 0) {
    return "";
  }

  const parts: string[] = [];
  let totalSize = 0;

  for (const file of files) {
    const fileContentParts: string[] = [];
    fileContentParts.push(`【文件: ${file.name}】`);

    if (file.size) {
      fileContentParts.push(`大小: ${(file.size / 1024).toFixed(2)} KB`);
    }

    if (file.error) {
      fileContentParts.push(`错误: ${file.error}`);
    } else if (file.preview) {
      fileContentParts.push(`总行数: ${file.preview.totalRows}`);
      fileContentParts.push(`列: ${file.preview.columns.join(", ")}`);
      fileContentParts.push(
        `数据预览（前${file.preview.rows.length}行，共${file.preview.totalRows}行）:`
      );
      fileContentParts.push(JSON.stringify(file.preview.rows, null, 2));
    } else if (file.content) {
      fileContentParts.push("内容:");
      fileContentParts.push(file.content);
      if (file.content.length >= MAX_FILE_CONTENT_LENGTH) {
        fileContentParts.push("\n[注意：文件内容已截断，仅显示前部分内容]");
      }
    } else {
      fileContentParts.push(`URL: ${file.url}`);
    }

    const fileSection = fileContentParts.join("\n");

    // Check if adding this file would exceed the total limit
    if (totalSize + fileSection.length > MAX_TOTAL_ATTACHMENTS_SIZE) {
      parts.push("\n[警告：附件内容总大小超出限制，后续文件内容未包含]");
      break;
    }

    parts.push(fileSection);
    totalSize += fileSection.length;
    parts.push(""); // Empty line between files
  }

  return parts.join("\n");
}
