import { type NextRequest, NextResponse } from "next/server";
import { listWorkspaceFiles } from "@/lib/storage/workspace";

const MAX_FILES = 200;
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

type FileNode = {
  name: string;
  type: "file";
  path: string;
};

type DirNode = {
  name: string;
  type: "directory";
  path: string;
  children: TreeNode[];
};

type TreeNode = FileNode | DirNode;

function buildTree(files: string[]): TreeNode[] {
  const root: DirNode = { name: "", type: "directory", path: "", children: [] };
  for (const filePath of files.slice(0, MAX_FILES)) {
    const parts = filePath.split("/").filter(Boolean);
    let current = root;
    for (const [index, name] of parts.entries()) {
      const itemPath = parts.slice(0, index + 1).join("/");
      const isFile = index === parts.length - 1;
      let child = current.children.find((node) => node.path === itemPath);
      if (!child) {
        child = isFile
          ? { name, type: "file", path: itemPath }
          : { name, type: "directory", path: itemPath, children: [] };
        current.children.push(child);
      }
      if (child.type === "directory") current = child;
    }
  }
  const sort = (nodes: TreeNode[]) => {
    nodes.sort(
      (a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name)
    );
    for (const node of nodes)
      if (node.type === "directory") sort(node.children);
  };
  sort(root.children);
  return root.children;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const chatId = validateChatId(searchParams.get("chatId"));

    const files = await listWorkspaceFiles(chatId);
    const tree = buildTree(
      files
        .map((file) => file.path)
        .filter((file) => !file.startsWith("__") && !file.startsWith("."))
    );

    return NextResponse.json(
      { tree },
      {
        headers: { "Cache-Control": "no-store" },
      }
    );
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
