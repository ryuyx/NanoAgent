import assert from "node:assert/strict";
import test from "node:test";

import { getAvatarUrl } from "../../../lib/avatar";
import { resolveLoginRedirect } from "../../../lib/auth/login-required";

test("getAvatarUrl returns null when base url is not configured", () => {
  const prev = process.env.NEXT_PUBLIC_BPM_AVATAR_BASE_URL;
  process.env.NEXT_PUBLIC_BPM_AVATAR_BASE_URL = "";
  assert.equal(getAvatarUrl("12345"), null);
  process.env.NEXT_PUBLIC_BPM_AVATAR_BASE_URL = prev;
});

test("getAvatarUrl still returns null for blank workNumber", () => {
  assert.equal(getAvatarUrl(null), null);
  assert.equal(getAvatarUrl("  "), null);
});

test("resolveLoginRedirect falls back to internal login when IAM is absent", () => {
  const prev = process.env.SSO_IAM_BASE_URL;
  delete process.env.SSO_IAM_BASE_URL;
  assert.deepEqual(resolveLoginRedirect(), { kind: "internal", url: "/login" });
  process.env.SSO_IAM_BASE_URL = prev;
});

test("resolveLoginRedirect uses configured external url when IAM is present", () => {
  const prev = process.env.SSO_IAM_BASE_URL;
  const prevLogin = process.env.EXTERNAL_LOGIN_URL;
  process.env.SSO_IAM_BASE_URL = "https://iam.example/x";
  process.env.EXTERNAL_LOGIN_URL = "https://sso.example/home";
  assert.deepEqual(resolveLoginRedirect(), {
    kind: "external",
    url: "https://sso.example/home",
  });
  process.env.SSO_IAM_BASE_URL = prev;
  process.env.EXTERNAL_LOGIN_URL = prevLogin;
});
