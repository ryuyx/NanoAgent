import assert from "node:assert/strict";
import test from "node:test";

import {
  createGuestToken,
  hashIp,
  isGuest,
  resolveGuestMaxPerIpPerDay,
} from "../../../lib/auth/guest-identity";
import { getClientIp } from "../../../lib/request-ip";

test("createGuestToken is url-safe and unique", () => {
  const a = createGuestToken();
  const b = createGuestToken();
  assert.match(a, /^[A-Za-z0-9_-]+$/);
  assert.ok(a.length >= 40);
  assert.notEqual(a, b);
});

test("hashIp is stable and hides the raw address", () => {
  const h1 = hashIp("10.1.2.3");
  const h2 = hashIp("10.1.2.3");
  assert.equal(h1, h2);
  assert.equal(h1.length, 64);
  assert.ok(!h1.includes("10.1.2.3"));
  assert.notEqual(hashIp("10.1.2.3"), hashIp("10.1.2.4"));
});

test("isGuest detects the guest flag", () => {
  assert.equal(isGuest({ isGuest: true }), true);
  assert.equal(isGuest({ isGuest: false }), false);
  assert.equal(isGuest(null), false);
  assert.equal(isGuest(undefined), false);
  assert.equal(isGuest({}), false);
});

test("getClientIp prefers the first x-forwarded-for hop", () => {
  const h = new Headers({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" });
  assert.equal(getClientIp(h), "1.2.3.4");
});

test("getClientIp falls back to x-real-ip then undefined", () => {
  assert.equal(getClientIp(new Headers({ "x-real-ip": "9.9.9.9" })), "9.9.9.9");
  assert.equal(getClientIp(new Headers()), undefined);
});

test("resolveGuestMaxPerIpPerDay honours the configured value", () => {
  const prev = process.env.GUEST_MAX_PER_IP_PER_DAY;
  process.env.GUEST_MAX_PER_IP_PER_DAY = "5";
  assert.equal(resolveGuestMaxPerIpPerDay(), 5);
  process.env.GUEST_MAX_PER_IP_PER_DAY = "0";
  assert.equal(resolveGuestMaxPerIpPerDay(), 0);
  delete process.env.GUEST_MAX_PER_IP_PER_DAY;
  assert.equal(resolveGuestMaxPerIpPerDay(), 3);
  process.env.GUEST_MAX_PER_IP_PER_DAY = prev;
});

test("resolveGuestMaxPerIpPerDay disables the cap in test environments", () => {
  const prevCap = process.env.GUEST_MAX_PER_IP_PER_DAY;
  const prevPw = process.env.PLAYWRIGHT;
  process.env.GUEST_MAX_PER_IP_PER_DAY = "3";
  process.env.PLAYWRIGHT = "True";
  // Playwright mints a fresh identity per test, all from 127.0.0.1; without
  // this the 4th test would be blocked at the login page.
  assert.equal(resolveGuestMaxPerIpPerDay(), 0);
  delete process.env.PLAYWRIGHT;
  process.env.GUEST_MAX_PER_IP_PER_DAY = prevCap;
  process.env.PLAYWRIGHT = prevPw;
});
