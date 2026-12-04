import "server-only";

import {
  copyWorkspace,
  deleteWorkspaceContainer,
} from "@/lib/storage/workspace";

// Case-owned workspaces live under a container prefixed with `__` so they are
// treated as internal dirs and excluded from chat workspace listings.
export function caseWorkspaceContainer(caseId: number): string {
  return `__case_${caseId}`;
}

export function isCaseWorkspaceContainer(containerId: string): boolean {
  return containerId.startsWith("__case_");
}

/** Seed a case-owned workspace from its source chat, best-effort. */
export async function populateCaseWorkspace(
  caseId: number,
  sourceChatId?: string | null
): Promise<void> {
  if (!sourceChatId) {
    return;
  }
  try {
    await copyWorkspace(sourceChatId, caseWorkspaceContainer(caseId));
  } catch (error) {
    console.error({
      scope: "case-workspace",
      operation: "populateCaseWorkspace",
      caseId,
      error,
    });
  }
}

/** Remove a case-owned workspace, best-effort. */
export async function clearCaseWorkspace(caseId: number): Promise<void> {
  try {
    await deleteWorkspaceContainer(caseWorkspaceContainer(caseId));
  } catch (error) {
    console.error({
      scope: "case-workspace",
      operation: "clearCaseWorkspace",
      caseId,
      error,
    });
  }
}
