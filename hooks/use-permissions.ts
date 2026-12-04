"use client";

import useSWR from "swr";
import type { PermissionsResponse } from "@/app/(chat)/api/permissions/route";
import type { ToolName } from "@/lib/ai/tools/tool-catalog";
import { fetcher } from "@/lib/utils";

// Fetches the current user's role-based permission set (allowed tools +
// skills). The UI uses this to hide options the user's role cannot invoke.
// Enforcement itself always happens server-side in /api/chat.
export function usePermissions() {
  const { data } = useSWR<PermissionsResponse>(
    `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/permissions`,
    fetcher,
    { revalidateOnFocus: false }
  );

  const allowedTools: ToolName[] = (data?.allowedTools ?? []) as ToolName[];
  const allowedSkills: string[] = data?.allowedSkills ?? [];
  const isAdmin: boolean = data?.isAdmin ?? false;

  const hasTool = (name: ToolName) => allowedTools.includes(name);
  const hasSkill = (name: string) => allowedSkills.includes(name);
  const isAllowedTool = new Set(allowedTools);
  const isAllowedSkill = new Set(allowedSkills);

  return {
    roles: data?.roles,
    allowedTools,
    allowedSkills,
    isAdmin,
    hasTool,
    hasSkill,
    isAllowedTool,
    isAllowedSkill,
    // Whether permissions have loaded yet. Until they do we optimistically
    // allow everything on the client; the server still enforces the real set.
    isLoading: !data,
  };
}
