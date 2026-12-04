// Workspace (sandbox) files that have a published static copy under
// `public/cases/<code>/...`. Clicking/linking such a file opens the published
// URL in a new browser tab instead of only previewing in the workspace panel.
// Key = workspace file name, value = path relative to the public root.
const PUBLISHED_CASE_FILES: Record<string, string> = {};

/** Resolve a published static URL for a workspace file name, if any. */
export function publishedCaseUrl(fileName: string): string | undefined {
  const rel = PUBLISHED_CASE_FILES[fileName];
  if (!rel) return undefined;
  return `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${rel}`;
}