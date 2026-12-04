export type ToolMetadata = {
  label: string;
  description: string;
};

export const TOOL_CATALOG = [
  {
    name: "webSearch",
    builtin: false,
    metadata: {
      label: "联网搜索",
      description: "搜索互联网以获取最新、实时的信息",
    },
  },
  {
    name: "executePython",
    builtin: true,
    metadata: {
      label: "执行 Python",
      description: "在聊天工作区运行 Python 代码以获取确切结果",
    },
  },
  {
    name: "runShell",
    builtin: true,
    metadata: {
      label: "Shell 命令",
      description: "在沙箱工作区执行 Shell 命令",
    },
  },
  {
    name: "read",
    builtin: true,
    metadata: {
      label: "读取文件",
      description: "读取沙箱工作区中的文件或目录内容",
    },
  },
  {
    name: "write",
    builtin: true,
    metadata: {
      label: "写入文件",
      description: "在沙箱工作区中写入并覆盖文件内容",
    },
  },
  {
    name: "edit",
    builtin: true,
    metadata: {
      label: "编辑文件",
      description: "在沙箱工作区中按精确字符串替换编辑文件",
    },
  },
  {
    name: "retrieveKnowledge",
    builtin: false,
    metadata: {
      label: "知识库检索",
      description: "搜索已配置的内部知识库获取文档与参考资料",
    },
  },
  {
    name: "question",
    builtin: true,
    metadata: {
      label: "向用户提问",
      description: "当存在多个可行路径时，向用户提问以选择最佳方案",
    },
  },
  {
    name: "skill",
    builtin: true,
    metadata: {
      label: "加载技能",
      description: "加载指定技能的完整指南与资源文件列表",
    },
  },
  {
    name: "todo",
    builtin: true,
    metadata: {
      label: "待办清单",
      description: "创建并更新当前任务的待办清单，向用户展示工作计划",
    },
  },
] as const satisfies readonly {
  name: string;
  builtin: boolean;
  metadata: ToolMetadata;
}[];

export type ToolName = (typeof TOOL_CATALOG)[number]["name"];

export const ALL_TOOL_NAMES = TOOL_CATALOG.map((tool) => tool.name) as [
  ToolName,
  ...ToolName[],
];

// 内置工具：始终启用，用户无法配置（执行 Python / Shell / 读写编辑文件）
export const BUILTIN_TOOL_NAMES = TOOL_CATALOG.filter(
  (tool) => tool.builtin
).map((tool) => tool.name) as ToolName[];

// 可配置工具：用户可在工具选择器中开关
export const CONFIGURABLE_TOOL_NAMES = TOOL_CATALOG.filter(
  (tool) => !tool.builtin
).map((tool) => tool.name) as ToolName[];

export const TOOL_METADATA = Object.fromEntries(
  TOOL_CATALOG.map((tool) => [tool.name, tool.metadata])
) as Record<ToolName, ToolMetadata>;
