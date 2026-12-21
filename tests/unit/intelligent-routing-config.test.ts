import assert from "node:assert/strict";
import test from "node:test";

import {
  isIntelligentStrategy,
  normalizeIntelligentRoutingConfig,
  normalizeIntelligentRoutingFilter,
} from "../../src/lib/combos/intelligentRouting.ts";

test("routing filters and strategies require exact string matches", () => {
  for (const filter of ["all", "deterministic", "intelligent"]) {
    assert.equal(normalizeIntelligentRoutingFilter(filter), filter);
  }
  for (const strategy of ["auto", "lkgp"]) assert.equal(isIntelligentStrategy(strategy), true);
  for (const value of [null, 1, ["auto"], "AUTO", " intelligent ", "unknown"]) {
    assert.equal(normalizeIntelligentRoutingFilter(value), "all");
    assert.equal(isIntelligentStrategy(value), false);
  }
});

test("candidate pools retain string order, whitespace and duplicates", () => {
  const candidatePool = ["a", 3, null, " b ", {}, ["c"], "", "a"];
  assert.deepEqual(normalizeIntelligentRoutingConfig({ candidatePool }).candidatePool, [
    "a",
    " b ",
    "",
    "a",
  ]);
  assert.deepEqual(normalizeIntelligentRoutingConfig({ candidatePool: "a" }).candidatePool, []);
});
