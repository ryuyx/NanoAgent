import { getSkillCatalog } from "@/lib/ai/skills/loader";

// Returns the catalog of built-in skills (name/label/description) for the
// client-side skill selector. Skills are loaded from SKILL.md packages under
// lib/ai/skills/. User-installable skills are intentionally not supported.
export function GET() {
  const skills = getSkillCatalog();
  return Response.json(
    { skills },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } }
  );
}
