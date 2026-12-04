import { getAllCases } from "@/lib/cases/library";

export async function GET() {
  try {
    const cases = await getAllCases();
    return Response.json({ cases });
  } catch {
    return Response.json({ cases: [] });
  }
}
