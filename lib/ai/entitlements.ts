import "server-only";

import { TOOL_CATALOG, type ToolName } from "@/lib/ai/tools/tool-catalog";
import { getRolesByCodes } from "@/lib/db/queries";
import type { Role } from "@/lib/db/schema";

// Sentinel meaning "the role may use every available item". Stored as a single
// element "*" in the JSON array column.
export const ALLOW_ALL = "*";

export const ALL_TOOL_NAMES: readonly ToolName[] = TOOL_CATALOG.map(
  (t) => t.name
);

export type ResolvedEntitlements = {
  allowedTools: readonly ToolName[];
  allowedSkills: readonly string[];
  maxMessagesPerHour: number;
  isAdmin: boolean;
};

function normalizeAllowedSet(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((v): v is string => typeof v === "string");
}

function expand(set: readonly string[], known: readonly string[]): string[] {
  if (set.includes(ALLOW_ALL)) {
    return [...known];
  }
  return [...set];
}

/**
 * Resolve a user's entitlements from their set of role codes by reading the
 * role directory from the database. A user may hold multiple roles; their
 * effective permissions are the UNION of every role they hold. The rate limit
 * is the most permissive of the set, and platform admin is granted if any role
 * has isAdmin=true. Role codes not present in idp_ai_role contribute
 * nothing (never widens permissions).
 */
export async function resolveEntitlements(
  roleCodes: readonly string[],
  knownSkills: readonly string[]
): Promise<ResolvedEntitlements> {
  const effectiveCodes: readonly string[] =
    roleCodes.length > 0 ? roleCodes : [];

  if (effectiveCodes.length === 0) {
    return {
      allowedTools: [],
      allowedSkills: [],
      maxMessagesPerHour: 0,
      isAdmin: false,
    };
  }

  const roles: Role[] = await getRolesByCodes([...effectiveCodes]);

  const allowedTools = new Set<ToolName>();
  const allowedSkills = new Set<string>();
  let maxMessagesPerHour = 0;
  let isAdmin = false;

  const knownToolNames = ALL_TOOL_NAMES as readonly string[];

  for (const r of roles) {
    const tools = normalizeAllowedSet(r.allowedTools);
    for (const name of expand(tools, knownToolNames)) {
      if (knownToolNames.includes(name)) {
        allowedTools.add(name as ToolName);
      }
    }
    const skills = normalizeAllowedSet(r.allowedSkills);
    for (const name of expand(skills, knownSkills)) {
      if (knownSkills.includes(name)) {
        allowedSkills.add(name);
      }
    }
    maxMessagesPerHour = Math.max(maxMessagesPerHour, r.maxMessagesPerHour);
    if (r.isAdmin) {
      isAdmin = true;
    }
  }

  return {
    allowedTools: [...allowedTools],
    allowedSkills: [...allowedSkills],
    maxMessagesPerHour,
    isAdmin,
  };
}
