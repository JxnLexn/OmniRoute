import assert from "node:assert/strict";
import test from "node:test";

import { asCombo } from "../../src/lib/combos/asCombo.ts";

test("endpoint combos preserve ordered steps and routing metadata without rewriting the record", () => {
  const models = ["a/model", { kind: "model", model: "b/model", connectionId: "pinned" }];
  const record = Object.freeze({
    name: 42,
    models,
    strategy: "priority",
    config: { retries: 2 },
    isHidden: true,
  });
  const combo = asCombo(record);
  assert.deepEqual(combo, { ...record, name: "42" });
  assert.equal(combo.models, models);
  assert.equal(record.name, 42);
});

test("mapping persisted combos defaults missing or malformed fields independently", () => {
  const [first, second] = [{}, { name: 0, models: "not-an-array" }].map(asCombo);
  assert.deepEqual(first, { name: "", models: [] });
  assert.deepEqual(second, first);
  assert.notEqual(first.models, second.models);
});
