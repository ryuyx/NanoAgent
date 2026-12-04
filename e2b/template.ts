import { Template } from "e2b";

/**
 * Optional prebuilt E2B template for the sandbox backend.
 *
 * The default `base` template works out of the box — the running app installs
 * pandas/numpy/matplotlib/openpyxl on demand and the CJK font when matplotlib
 * is first used. Prebuilding this template just removes that one-time cost on
 * every fresh sandbox.
 *
 * Build it with:
 *   pnpm e2b:build
 * then set E2B_TEMPLATE=chatbot-sandbox (or the name you chose).
 */
export const template = Template()
  .fromBaseImage()
  .aptInstall(["fonts-wqy-microhei"])
  .pipInstall(["matplotlib", "pandas", "numpy", "openpyxl"])
  .makeDir(["/workspace", "/skills"]);
