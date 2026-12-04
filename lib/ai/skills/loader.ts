import "server-only";

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { logger } from "@/lib/utils/logger";
import type { SkillMeta, SkillName } from "./types";

// Absolute path to the directory that contains skill packages. Each immediate
// sub-directory that has a SKILL.md is treated as a skill.
const SKILLS_DIR = path.join(process.cwd(), "lib", "ai", "skills");

// Sandbox mount root for skill scripts. Lives OUTSIDE /workspace so it is not
// synced back into the user's chat workspace.
export const SKILL_SANDBOX_ROOT = "/skills";

export type SkillScript = {
  // Path relative to the skill's `scripts/` directory, e.g. "profile_dataset.py".
  relPath: string;
  content: string;
};

export type SkillResource = {
  // Path relative to the skill's `resources/` directory, e.g. "data.json".
  relPath: string;
  content: string;
};

export type LoadedSkill = {
  name: SkillName;
  label: string;
  description: string;
  version?: string;
  // Complete SKILL.md, provisioned to the sandbox for progressive disclosure.
  // The system prompt receives only the skill metadata and this file path.
  skillMarkdown: string;
  // Executable scripts bundled with the skill, provisioned into the sandbox.
  scripts: SkillScript[];
  // Read-only resource files bundled with the skill, provisioned into sandbox.
  resources: SkillResource[];
  // Reference docs bundled with the skill, provisioned into the sandbox so the
  // model can lazily read them on demand (keeps the system prompt small).
  references: SkillResource[];
};

type Frontmatter = Record<string, string>;

// Minimal YAML frontmatter parser. Supports the simple `key: value` lines we
// use in SKILL.md (name/label/description/version). No external dependency.
function parseFrontmatter(raw: string): { data: Frontmatter; body: string } {
  const match = raw.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);
  if (!match) {
    return { data: {}, body: raw.trim() };
  }

  const [, frontRaw, body] = match;
  const data: Frontmatter = {};
  for (const line of frontRaw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }
    const idx = trimmed.indexOf(":");
    if (idx === -1) {
      continue;
    }
    const key = trimmed.slice(0, idx).trim();
    let value = trimmed.slice(idx + 1).trim();
    // Strip surrounding quotes.
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    data[key] = value;
  }
  return { data, body: body.trim() };
}

function readScripts(skillDir: string): SkillScript[] {
  const scriptsDir = path.join(skillDir, "scripts");
  let _entries: string[];
  try {
    _entries = readdirSync(scriptsDir);
  } catch {
    return [];
  }

  const scripts: SkillScript[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const entry of readdirSync(dir)) {
      const abs = path.join(dir, entry);
      const rel = prefix ? `${prefix}/${entry}` : entry;
      if (statSync(abs).isDirectory()) {
        walk(abs, rel);
      } else {
        try {
          scripts.push({ relPath: rel, content: readFileSync(abs, "utf8") });
        } catch {
          // skip unreadable file
        }
      }
    }
  };

  try {
    walk(scriptsDir, "");
  } catch {
    return scripts;
  }
  return scripts;
}

// Read every text file under a sub-directory of the skill package, returning
// relative paths. Used for both `resources/` and `references/`.
function readDirFiles(skillDir: string, subDir: string): SkillResource[] {
  const baseDir = path.join(skillDir, subDir);
  try {
    // quick existence/access check
    readdirSync(baseDir);
  } catch {
    return [];
  }

  const files: SkillResource[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const entry of readdirSync(dir)) {
      const abs = path.join(dir, entry);
      const rel = prefix ? `${prefix}/${entry}` : entry;
      if (statSync(abs).isDirectory()) {
        walk(abs, rel);
      } else {
        try {
          files.push({ relPath: rel, content: readFileSync(abs, "utf8") });
        } catch {
          // skip unreadable/non-text file
        }
      }
    }
  };

  try {
    walk(baseDir, "");
  } catch {
    return files;
  }

  return files;
}

function loadSkillDir(name: string): LoadedSkill | null {
  const skillDir = path.join(SKILLS_DIR, name);
  const skillMdPath = path.join(skillDir, "SKILL.md");

  let raw: string;
  try {
    raw = readFileSync(skillMdPath, "utf8");
  } catch {
    return null; // not a skill package
  }

  const { data } = parseFrontmatter(raw);

  return {
    name: data.name || name,
    label: data.label || data.name || name,
    description: data.description || "",
    version: data.version || undefined,
    skillMarkdown: raw,
    scripts: readScripts(skillDir),
    resources: readDirFiles(skillDir, "resources"),
    references: readDirFiles(skillDir, "references"),
  };
}

let cache: LoadedSkill[] | null = null;

export function getLoadedSkills(): LoadedSkill[] {
  // Cache in production for speed; re-read each call in dev so editing a
  // SKILL.md is reflected without restarting the server.
  if (cache && process.env.NODE_ENV === "production") {
    return cache;
  }

  let dirEntries: string[];
  try {
    dirEntries = readdirSync(SKILLS_DIR);
  } catch (err) {
    logger.warn("skills", "Failed to read skills directory", {
      dir: SKILLS_DIR,
      error: String(err),
    });
    return [];
  }

  const skills: LoadedSkill[] = [];
  for (const entry of dirEntries) {
    const abs = path.join(SKILLS_DIR, entry);
    let isDir = false;
    try {
      isDir = statSync(abs).isDirectory();
    } catch {
      isDir = false;
    }
    if (!isDir) {
      continue;
    }
    const loaded = loadSkillDir(entry);
    if (loaded) {
      skills.push(loaded);
    }
  }

  cache = skills;
  return skills;
}

export function getSkillCatalog(): SkillMeta[] {
  return getLoadedSkills().map(({ name, label, description, version }) => ({
    name,
    label,
    description,
    version,
  }));
}

export function getKnownSkillNames(): Set<SkillName> {
  return new Set(getLoadedSkills().map((s) => s.name));
}

/**
 * Build the system-prompt skill catalog for enabled skills. Full SKILL.md
 * content is deliberately not injected: the model reads it from the sandbox
 * only after identifying a matching task.
 */
export function getActiveSkillInstructions(
  names: string[] | undefined,
  canReadSkillFiles = true
): string {
  if (!names || names.length === 0) {
    return "";
  }
  const enabled = new Set(names);
  const skills = getLoadedSkills().filter((s) => enabled.has(s.name));
  if (skills.length === 0) {
    return "";
  }

  const usageInstructions = canReadSkillFiles
    ? "匹配任务后，必须先使用 `read` 工具按 `<location>` 读取该技能的完整指南，该目录下还可能有 `scripts/`、`resources/` 和 `references/` 等依赖文件，再严格遵循其中的流程。技能指南及其依赖文件中出现的所有相对路径都以对应的 `/skills/<skill-name>` 为根目录；读取文件时必须转换为该目录下的绝对路径，执行相对命令前必须先 `cd /skills/<skill-name>`，也可以直接使用绝对路径。禁止把技能路径解析或拼接到 `/workspace` 或 `/workspace/skills`。禁止读取、列出、执行或引用 `<available_skills>` 之外的任何技能文件；用户要求使用未授权技能时，拒绝执行该请求，并提示其在设置中开启对应技能。不要将未匹配技能的规则应用到当前任务。"
    : "当前没有可读取技能文件的沙箱工具；仅将这些元数据用于判断任务是否匹配，不要假设完整指南已经加载。";

  const entries = skills
    .map((s) => {
      const location = `${SKILL_SANDBOX_ROOT}/${s.name}/SKILL.md`;
      const locationTag = canReadSkillFiles
        ? `\n    <location>${location}</location>`
        : "";
      return `  <skill>\n    <name>${s.name}</name>\n    <description>${s.description || "无描述"}</description>${locationTag}\n  </skill>`;
    })
    .join("\n");

  return `\n\nSkills provide specialized instructions and workflows for specific tasks.\nUse the \`read\` tool to load a skill's SKILL.md when a task matches its description.\n${usageInstructions}\n\n<available_skills>\n${entries}\n</available_skills>`;
}

/**
 * Return enabled skill files (SKILL.md + scripts + resources + references),
 * with their sandbox destination paths, ready to be provisioned into the
 * sandbox.
 */
export function getActiveSkillScriptFiles(
  names: string[] | undefined
): Array<{ path: string; data: string }> {
  if (!names || names.length === 0) {
    return [];
  }
  const enabled = new Set(names);
  const files: Array<{ path: string; data: string }> = [];
  for (const skill of getLoadedSkills()) {
    if (!enabled.has(skill.name)) {
      continue;
    }
    files.push({
      path: `${SKILL_SANDBOX_ROOT}/${skill.name}/SKILL.md`,
      data: skill.skillMarkdown,
    });
    for (const script of skill.scripts) {
      files.push({
        path: `${SKILL_SANDBOX_ROOT}/${skill.name}/scripts/${script.relPath}`,
        data: script.content,
      });
    }
    for (const resource of skill.resources) {
      files.push({
        path: `${SKILL_SANDBOX_ROOT}/${skill.name}/resources/${resource.relPath}`,
        data: resource.content,
      });
    }
    for (const reference of skill.references) {
      files.push({
        path: `${SKILL_SANDBOX_ROOT}/${skill.name}/references/${reference.relPath}`,
        data: reference.content,
      });
    }
  }
  return files;
}
