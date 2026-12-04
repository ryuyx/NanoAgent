// Client-safe agent types. This module MUST stay free of `fs`/`server-only`
// so it can be imported from client components (the agent selector, the chat
// hook). The actual persona system prompt strings are loaded by `./prompts`
// (server-only) and injected by the chat API route.
import type { ToolName } from "@/lib/ai/tools/tool-catalog";

export type AgentId = string;

// 功能（一级分类），例如「数据分析」「文档撰写」。
export type AgentCategoryId = string;

export type AgentMeta = {
  id: AgentId;
  category: AgentCategoryId;
  label: string;
  description: string;
  // 该 agent 允许调用的工具。缺省时（undefined）沿用用户在“工具”栏的勾选；
  // 显式给出时，选中的 agent 只允许这些工具（仍受角色权限过滤）。
  allowedTools?: ToolName[];
  // 该 agent 允许启用的技能（默认：无）。
  allowedSkills?: string[];
};

export type AgentCategoryMeta = {
  id: AgentCategoryId;
  label: string;
  description?: string;
};
