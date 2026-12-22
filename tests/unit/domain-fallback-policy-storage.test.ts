import assert from "node:assert/strict";
import test from "node:test";

import { createTempDataDir } from "../_setup/tempDataDir.ts";

const { cleanup } = createTempDataDir("fallback-storage-");
test.after(cleanup);
const { getDbInstance } = await import("../../src/lib/db/core.ts");
const { saveFallbackChain } = await import("../../src/lib/db/domainState.ts");
const {
  getNextFallback,
  hasFallback,
  registerFallback,
  removeFallback,
  resetAllFallbacks,
  resolveFallbackChain,
} = await import("../../src/domain/fallbackPolicy.ts");

test("fallback selection survives unreadable storage and reloads persisted chains after reset", () => {
  const db = getDbInstance();
  const saved = [{ provider: "stored", priority: 1, enabled: true }];
  saveFallbackChain("catalog", saved);

  // The temporary view shadows the table with malformed JSON and rejects writes.
  db.exec(`
    CREATE TEMP VIEW domain_fallback_chains AS
    SELECT 'catalog' AS model, '[' AS chain
  `);
  assert.equal(getNextFallback("catalog"), null);
  registerFallback("catalog", [
    { provider: "later", priority: 2 },
    { provider: "disabled", priority: 0, enabled: false },
    { provider: "first", priority: 1 },
  ]);
  assert.equal(getNextFallback("catalog"), "first");
  assert.equal(getNextFallback("catalog", ["first"]), "later");
  assert.equal(removeFallback("catalog"), true);
  assert.equal(hasFallback("catalog"), false);

  registerFallback("temporary", [{ provider: "memory" }]);
  assert.equal(hasFallback("temporary"), true);
  resetAllFallbacks();
  db.exec("DROP VIEW temp.domain_fallback_chains");
  assert.equal(hasFallback("temporary"), false);
  assert.deepEqual(resolveFallbackChain("catalog"), saved);
});
