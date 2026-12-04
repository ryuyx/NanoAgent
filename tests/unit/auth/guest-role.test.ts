import assert from "node:assert/strict";
import test from "node:test";

import { BUILTIN_ROLE_CODES } from "../../../lib/db/schema";

test("guest role is registered and user stays first", () => {
  assert.deepEqual([...BUILTIN_ROLE_CODES], ["user", "admin", "guest"]);
});
