import { getSkillCatalog } from "@/lib/ai/skills/loader";
import {
  CONFIGURABLE_TOOL_NAMES,
  TOOL_CATALOG,
  TOOL_METADATA,
} from "@/lib/ai/tools/tool-catalog";
import { requirePlatformAdmin } from "@/lib/auth/admin";
import { ChatbotError } from "@/lib/errors";

// Returns the catalog of tools and skills available for permission
// configuration. Tools are split into builtin (always-on, not configurable)
// and configurable. Skills come from the loaded skill packages.
export async function GET() {
  try {
    await requirePlatformAdmin();
    const skills = getSkillCatalog();
    const tools = CONFIGURABLE_TOOL_NAMES.map((name) => ({
      name,
      label: TOOL_METADATA[name].label,
      description: TOOL_METADATA[name].description,
    }));
    const builtinTools = TOOL_CATALOG.filter((t) => t.builtin).map((t) => ({
      name: t.name,
      label: t.metadata.label,
      description: t.metadata.description,
    }));
    return Response.json({ tools, builtinTools, skills });
  } catch (error) {
    if (error instanceof ChatbotError) {
      return error.toResponse();
    }
    throw error;
  }
}
