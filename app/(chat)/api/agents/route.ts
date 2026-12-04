import { getAgentCatalog } from "@/lib/ai/agents/registry";

// Returns the catalog of preset agents grouped into categories (功能/智能体)
// for the client-side agent selector. Only client-safe metadata is exposed;
// persona system prompts stay server-only.
export function GET() {
  const { categories, agents } = getAgentCatalog();
  return Response.json(
    { categories, agents },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } }
  );
}
