import "server-only";

import {
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { logger } from "@/lib/utils/logger";
import { getStorageConfig, isS3StorageEnabled } from "./config";
import {
  objectKey,
  s3DeleteObject,
  s3GetObject,
  s3ListObjects,
  s3PutObject,
} from "./s3";

const WORKSPACE_ROOT = path.join(process.cwd(), "public", "workspace");

/**
 * MIME types for workspace file extensions. Served by the `/workspace/...`
 * route and used when persisting sandbox outputs. Preferred over a stored
 * object contentType, which may be a generic fallback (e.g. RustFS stores
 * content-type-less uploads as `application/octet-stream`, which browsers
 * refuse to render inline).
 */
const WORKSPACE_CONTENT_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".bmp": "image/bmp",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".xls": "application/vnd.ms-excel",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".doc": "application/msword",
  ".pptx":
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".ppt": "application/vnd.ms-powerpoint",
  ".dwg": "application/acad",
  ".dxf": "application/dxf",
};

export function contentTypeFromPath(filePath: string): string | undefined {
  return WORKSPACE_CONTENT_TYPES[path.extname(filePath).toLowerCase()];
}

function isInternalWorkspacePath(relativePath: string): boolean {
  return relativePath.split("/").some((segment) => segment.startsWith("__"));
}

export type WorkspaceFile = {
  path: string;
  size: number;
  contentType?: string;
  lastModified?: Date;
};

export function workspacePath(chatId: string, relativePath: string): string {
  return path.join(WORKSPACE_ROOT, chatId, ...relativePath.split("/"));
}

export async function readWorkspaceFile(
  chatId: string,
  relativePath: string
): Promise<(WorkspaceFile & { body: Uint8Array }) | null> {
  if (!isS3StorageEnabled()) {
    try {
      const body = await readFile(workspacePath(chatId, relativePath));
      return { path: relativePath, size: body.length, body };
    } catch {
      return null;
    }
  }

  const { prefix } = getStorageConfig();
  const object = await s3GetObject(objectKey(prefix, chatId, relativePath));
  if (!object) {
    return null;
  }

  return {
    path: relativePath,
    size: object.body.length,
    body: object.body,
    contentType: object.contentType,
  };
}

export async function writeWorkspaceFile(
  chatId: string,
  relativePath: string,
  body: Uint8Array,
  contentType?: string
): Promise<void> {
  if (isS3StorageEnabled()) {
    const { prefix } = getStorageConfig();
    const key = objectKey(prefix, chatId, relativePath);
    await s3PutObject(key, body, contentType);
    logger.debug("storage", "Workspace file written to S3", {
      key,
      size: body.byteLength,
    });
    return;
  }

  const localPath = workspacePath(chatId, relativePath);
  await mkdir(path.dirname(localPath), { recursive: true });
  await writeFile(localPath, body);
  logger.debug("storage", "Workspace file written locally", {
    path: localPath,
    size: body.byteLength,
  });
}

export async function deleteWorkspaceFile(
  chatId: string,
  relativePath: string
): Promise<void> {
  if (isS3StorageEnabled()) {
    const { prefix } = getStorageConfig();
    await s3DeleteObject(objectKey(prefix, chatId, relativePath));
    return;
  }

  await rm(workspacePath(chatId, relativePath), { force: true });
}

/**
 * Recursively copy every file from one container directory to another
 * (e.g. seed a case-owned workspace from its source chat). Works for both the
 * local filesystem and the S3 storage backend. Quietly skips missing sources.
 */
export async function copyWorkspace(
  sourceContainer: string,
  targetContainer: string
): Promise<void> {
  const sourceFiles = await listWorkspaceFiles(sourceContainer);
  for (const file of sourceFiles) {
    const body = await readWorkspaceFile(sourceContainer, file.path);
    if (!body) {
      continue;
    }
    await writeWorkspaceFile(
      targetContainer,
      file.path,
      body.body,
      body.contentType
    );
  }
}

/**
 * Remove an entire workspace container directory (used to clean up a
 * case-owned workspace when its case is deleted).
 */
export async function deleteWorkspaceContainer(
  containerId: string
): Promise<void> {
  if (isS3StorageEnabled()) {
    const { prefix } = getStorageConfig();
    const objectPrefix = `${prefix}/${containerId}/`;
    const objects = await s3ListObjects(objectPrefix);
    for (const object of objects) {
      await s3DeleteObject(object.key);
    }
    return;
  }

  await rm(workspacePath(containerId, ""), { recursive: true, force: true });
}

export async function listWorkspaceFiles(
  chatId: string
): Promise<WorkspaceFile[]> {
  if (isS3StorageEnabled()) {
    const { prefix } = getStorageConfig();
    const objectPrefix = `${prefix}/${chatId}/`;
    const objects = await s3ListObjects(objectPrefix);
    return objects
      .map((object) => ({
        path: object.key.slice(objectPrefix.length),
        size: object.size,
        lastModified: object.lastModified,
      }))
      .filter(
        (file) =>
          file.path &&
          !file.path.includes("..") &&
          !isInternalWorkspacePath(file.path)
      );
  }

  return listLocalWorkspaceFiles(chatId);
}

async function listLocalWorkspaceFiles(
  chatId: string
): Promise<WorkspaceFile[]> {
  const files: WorkspaceFile[] = [];
  async function collect(
    directory: string,
    relativeBase: string
  ): Promise<void> {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const relativePath = relativeBase
        ? `${relativeBase}/${entry.name}`
        : entry.name;
      const absolutePath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        await collect(absolutePath, relativePath);
      } else if (entry.isFile()) {
        files.push({
          path: relativePath,
          size: (await stat(absolutePath)).size,
          lastModified: (await stat(absolutePath)).mtime,
        });
      }
    }
  }

  try {
    await collect(workspacePath(chatId, ""), "");
  } catch {
    return [];
  }
  return files;
}
