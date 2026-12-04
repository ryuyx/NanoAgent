import { tool } from "ai";
import { z } from "zod";
import { getLoadedSkills, SKILL_SANDBOX_ROOT } from "../skills/loader";
import { defineTool } from "./tool-definitions";

// Maximum number of bundled files to list in the skill_content output. The
// list is sampled so the tool result stays small; the model can read any of
// them on demand via the sandbox.
const MAX_FILES_TO_LIST = 10;

export const skill = defineTool(
  "skill",
  `Load a specialized skill when the task at hand matches one of the skills listed in the system prompt.

Use this tool to inject the skill's instructions and resources into current conversation.
The output may contain detailed workflow guidance as well as references to scripts,
files, etc. in the same directory as the skill.

The skill name must match one of the skills listed in your system prompt.`,
  ({ activeSkills }) =>
    tool({
      description:
        "Load a specialized skill when the task at hand matches one of the skills listed in the system prompt. Injects the skill's full SKILL.md guide plus a sampled list of its bundled files (scripts/resources/references) into the conversation.",
      inputSchema: z.object({
        name: z
          .string()
          .describe(
            "The skill name; must match one of the skills listed in the system prompt's <available_skills> block."
          ),
      }),
      execute: ({ name }) => {
        // Permission check: only skills the user enabled for this chat may be
        // loaded. This prevents the model from injecting an unapproved skill.
        const allowed = new Set(activeSkills ?? []);
        if (!allowed.has(name)) {
          return {
            success: false,
            name,
            skillContent: "",
            message: `Skill "${name}" is not enabled for this conversation. Available skills: ${
              allowed.size > 0 ? [...allowed].join(", ") : "none"
            }.`,
          };
        }

        const loaded = getLoadedSkills().find((s) => s.name === name);
        if (!loaded) {
          return {
            success: false,
            name,
            skillContent: "",
            message: `Skill "${name}" was not found on the server.`,
          };
        }

        const baseDir = `${SKILL_SANDBOX_ROOT}/${name}`;

        // Gather every bundled file path (scripts + resources + references).
        const allFiles: string[] = [];
        for (const s of loaded.scripts) {
          allFiles.push(`${baseDir}/scripts/${s.relPath}`);
        }
        for (const r of loaded.resources) {
          allFiles.push(`${baseDir}/resources/${r.relPath}`);
        }
        for (const r of loaded.references) {
          allFiles.push(`${baseDir}/references/${r.relPath}`);
        }

        const sampled = allFiles.slice(0, MAX_FILES_TO_LIST);
        const fileListBlock =
          sampled.length > 0
            ? sampled.map((p) => `<file>${p}</file>`).join("\n")
            : "";

        const skillContent = `<skill_content name="${name}">
${loaded.skillMarkdown}

Base directory for this skill: ${baseDir}
Relative paths in this skill (e.g., scripts/, reference/) are relative to this base directory.
Note: file list is sampled${
          allFiles.length > sampled.length
            ? ` (${sampled.length} of ${allFiles.length} files shown)`
            : ""
        }.

<skill_files>
${fileListBlock}
</skill_files>
</skill_content>`;

        return {
          success: true,
          name,
          label: loaded.label,
          skillContent,
          baseDir,
          fileCount: allFiles.length,
          sampledCount: sampled.length,
        };
      },
    })
);
