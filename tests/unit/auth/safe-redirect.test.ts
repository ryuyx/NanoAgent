import assert from "node:assert/strict";
import test from "node:test";

import { isSafeInternalPath } from "../../../lib/auth/safe-redirect";

test("accepts plain internal paths", () => {
  assert.equal(isSafeInternalPath("/"), true);
  assert.equal(isSafeInternalPath("/chat/abc?x=1"), true);
  assert.equal(isSafeInternalPath("/admin/users"), true);
});

test("rejects protocol-relative and backslash tricks", () => {
  assert.equal(isSafeInternalPath("//evil.com"), false);
  assert.equal(isSafeInternalPath("/\\evil.com"), false);
  assert.equal(isSafeInternalPath("/%09/evil"), false);
  assert.equal(isSafeInternalPath("https://evil.com"), false);
  assert.equal(isSafeInternalPath(""), false);
});

test("rejects control characters", () => {
  assert.equal(isSafeInternalPath("/a\nb"), false);
  assert.equal(isSafeInternalPath("/a\rb"), false);
});
