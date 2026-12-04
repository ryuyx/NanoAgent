/**
 * Build the optional prebuilt E2B template (see e2b/template.ts).
 *
 * Usage:
 *   E2B_API_KEY=... pnpm e2b:build
 *   E2B_TEMPLATE_NAME=my-sandbox pnpm e2b:build
 *
 * Then set E2B_TEMPLATE to the name printed at the end.
 */
import { defaultBuildLogger, Template } from "e2b";
import { template } from "../e2b/template";

async function main() {
  if (!process.env.E2B_API_KEY?.trim()) {
    console.error("E2B_API_KEY is required to build a template.");
    process.exit(1);
  }

  const name = process.env.E2B_TEMPLATE_NAME?.trim() || "chatbot-sandbox";
  console.log(`Building E2B template "${name}" ...`);

  const info = await Template.build(template, name, {
    cpuCount: 2,
    memoryMB: 2048,
    onBuildLogs: defaultBuildLogger(),
  });

  console.log("\nTemplate built.");
  console.log(`  name:     ${name}`);
  console.log(`  template: ${info.templateId}`);
  console.log(`\nSet E2B_TEMPLATE=${name} to use it.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
