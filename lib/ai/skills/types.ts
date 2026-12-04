// Client-safe skill types. This module MUST stay free of `fs`/`server-only`
// so it can be imported from client components (the skill selector, the chat
// hook). The actual skill data is loaded server-side from SKILL.md packages by
// `./loader` and exposed to the client via `GET /api/skills`.

// Skills are now filesystem packages (see ./loader), so the name is an open
// string rather than a literal union.
export type SkillName = string;

export type SkillMeta = {
  name: SkillName;
  label: string;
  description: string;
  version?: string;
};
