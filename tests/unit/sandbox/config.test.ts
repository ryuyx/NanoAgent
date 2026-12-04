import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveProviderId } from "../../../lib/sandbox/provider-select";

test("explicit selection wins", () => {
  assert.equal(
    resolveProviderId({
      SANDBOX_PROVIDER: "opensandbox",
      E2B_API_KEY: "k",
    } as unknown as NodeJS.ProcessEnv),
    "opensandbox"
  );
});

test("e2b api key selects e2b", () => {
  assert.equal(
    resolveProviderId({ E2B_API_KEY: "k" } as unknown as NodeJS.ProcessEnv),
    "e2b"
  );
});

test("opensandbox domain selects opensandbox", () => {
  assert.equal(
    resolveProviderId({
      OPENSANDBOX_DOMAIN: "h:8080",
    } as unknown as NodeJS.ProcessEnv),
    "opensandbox"
  );
});

test("e2b key beats opensandbox domain", () => {
  assert.equal(
    resolveProviderId({
      E2B_API_KEY: "k",
      OPENSANDBOX_DOMAIN: "h:8080",
    } as unknown as NodeJS.ProcessEnv),
    "e2b"
  );
});

test("nothing configured falls back to e2b", () => {
  assert.equal(resolveProviderId({} as unknown as NodeJS.ProcessEnv), "e2b");
});

test("blank values do not count as configured", () => {
  assert.equal(
    resolveProviderId({
      E2B_API_KEY: "   ",
      OPENSANDBOX_DOMAIN: " ",
    } as unknown as NodeJS.ProcessEnv),
    "e2b"
  );
});
