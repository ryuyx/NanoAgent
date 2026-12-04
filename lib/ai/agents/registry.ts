// Client-safe agent catalog. Mirrors lib/ai/skills/types.ts + lib/ai/skills/loader
// convention: metadata lives here (client-safe), the actual persona system prompt
// strings live in ./prompts (server-only, injected by the chat route).
import { BUILTIN_TOOL_NAMES } from "@/lib/ai/tools/tool-catalog";
import type { AgentCategoryMeta, AgentMeta } from "./types";

export const agentCategories: AgentCategoryMeta[] = [
  {
    id: "report",
    label: "报告审查",
    description: "报告审阅、校对与改进建议",
  },
];

export const agentModules: AgentMeta[] = [
  {
    id: "report-review",
    category: "report",
    label: "报告审查",
    description:
      "以数据审计视角审查报告：核对前后数据一致性、表格完整性、字体规范（微软雅黑）及错别字/语病，输出问题点。",
    allowedTools: [...BUILTIN_TOOL_NAMES],
    allowedSkills: [],
  },
];

export function getAgentCatalog(): {
  categories: AgentCategoryMeta[];
  agents: AgentMeta[];
} {
  return { categories: agentCategories, agents: agentModules };
}

export function getAgentMeta(id: string | undefined): AgentMeta | undefined {
  if (!id) {
    return undefined;
  }
  return agentModules.find((a) => a.id === id);
}

// 校验一个 agentId 是否是已知模板；性能敏感路径（聊天路由）使用它。
export function getKnownAgentIds(): Set<string> {
  return new Set(agentModules.map((a) => a.id));
}
