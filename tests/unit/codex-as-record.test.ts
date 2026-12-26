import assert from "node:assert/strict";
import test from "node:test";

import { asRecord } from "../../open-sse/executors/codex/asRecord.ts";

test("Codex record reads preserve the identity of non-array objects", () => {
  for (const value of [Object.freeze({ nested: true }), Object.create(null), new Date(0)]) {
    assert.equal(asRecord(value), value);
  }
});

test("Codex record reads return null for missing, primitive, callable and array values", () => {
  for (const value of [undefined, null, false, true, 0, 1, "", "text", () => ({}), [], [{}]]) {
    assert.equal(asRecord(value), null);
  }
});
