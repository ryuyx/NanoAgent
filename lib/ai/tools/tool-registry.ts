import { edit } from "./edit";
import { executePython } from "./execute-python";
import { question } from "./question";
import { read } from "./read";
import { retrieveKnowledge } from "./retrieve-knowledge";
import { runShell } from "./run-shell";
import { skill } from "./skill";
import { todo } from "./todo";
import {
  ALL_TOOL_NAMES,
  BUILTIN_TOOL_NAMES,
  CONFIGURABLE_TOOL_NAMES,
  TOOL_METADATA,
  type ToolName,
} from "./tool-catalog";
import { searchWeb } from "./web-search";
import { write } from "./write";

export const toolRegistry = [
  executePython,
  runShell,
  read,
  write,
  edit,
  question,
  skill,
  todo,
  searchWeb,
  retrieveKnowledge,
] as const;

export type { ToolName };
export {
  ALL_TOOL_NAMES,
  BUILTIN_TOOL_NAMES,
  CONFIGURABLE_TOOL_NAMES,
  TOOL_METADATA,
};

// Compile-time assertion: every tool in the catalog must have an entry in the
// registry. If this line produces a TypeScript error, a tool was added to
// tool-catalog.ts but not imported and listed above.
type RegistryName = (typeof toolRegistry)[number]["name"];
declare const _assertRegistryComplete: [ToolName] extends [RegistryName]
  ? true
  : never;
