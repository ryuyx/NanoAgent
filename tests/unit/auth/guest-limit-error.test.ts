import assert from "node:assert/strict";
import test from "node:test";

import { ChatbotError } from "../../../lib/errors";

test("rate_limit:guest maps to 429 and a guest-specific message", () => {
  const err = new ChatbotError("rate_limit:guest");
  assert.equal(err.statusCode, 429);
  assert.match(err.message, /10/);
  assert.match(err.message, /游客|guest/i);
});
