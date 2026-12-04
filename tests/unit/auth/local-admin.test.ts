import assert from "node:assert/strict";
import test from "node:test";

import {
  isLocalAdminEnabled,
  verifyAdminPassword,
} from "../../../lib/auth/local-admin";

test("local admin is disabled without env credentials", () => {
  const prevEmail = process.env.ADMIN_EMAIL;
  const prevPw = process.env.ADMIN_PASSWORD;
  const prevHash = process.env.ADMIN_PASSWORD_HASH;
  delete process.env.ADMIN_EMAIL;
  delete process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_PASSWORD_HASH;
  assert.equal(isLocalAdminEnabled(), false);
  process.env.ADMIN_EMAIL = prevEmail;
  process.env.ADMIN_PASSWORD = prevPw;
  process.env.ADMIN_PASSWORD_HASH = prevHash;
});

test("local admin enabled when email and plaintext password are set", () => {
  process.env.ADMIN_EMAIL = "admin@example.com";
  process.env.ADMIN_PASSWORD = "s3cret";
  delete process.env.ADMIN_PASSWORD_HASH;
  assert.equal(isLocalAdminEnabled(), true);
  assert.equal(verifyAdminPassword("s3cret"), true);
  assert.equal(verifyAdminPassword("wrong"), false);
  delete process.env.ADMIN_EMAIL;
  delete process.env.ADMIN_PASSWORD;
});

test("verifyAdminPassword fails closed when no password is configured", () => {
  delete process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_PASSWORD_HASH;
  assert.equal(verifyAdminPassword("anything"), false);
});
