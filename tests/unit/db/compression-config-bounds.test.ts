import assert from "node:assert/strict";
import test from "node:test";
import { normalizeContextBudgetConfig } from "../../../src/lib/db/compressionContextBudget.ts";
import {
  normalizeCcrConfig,
  normalizeSessionDedupConfig,
} from "../../../src/lib/db/compressionDetailNormalizers.ts";

test("compression limits floor counts while preserving fractional controls", () => {
  const budget = normalizeContextBudgetConfig({ outputReserve: 123.9, pct: 0.625 });
  assert.equal(budget.outputReserve, 123);
  assert.equal(budget.pct, 0.625);
  const ccr = normalizeCcrConfig({ minChars: 123.9, retrievalRampFactor: 1.75 });
  assert.equal(ccr.minChars, 123);
  assert.equal(ccr.retrievalRampFactor, 1.75);
  assert.equal(normalizeSessionDedupConfig({ minBlockChars: 9.9 }).minBlockChars, 9);
});

test("compression settings clamp finite values and fall back for invalid values", () => {
  assert.equal(normalizeContextBudgetConfig({ pct: 2 }).pct, 1);
  assert.equal(normalizeSessionDedupConfig({ minBlockChars: -1 }).minBlockChars, 1);
  assert.equal(normalizeCcrConfig({ minChars: 2_000_000 }).minChars, 1_000_000);
  for (const value of ["12", NaN, Infinity, null]) {
    assert.deepEqual(
      normalizeContextBudgetConfig({ pct: value, outputReserve: value }),
      normalizeContextBudgetConfig(null)
    );
    assert.deepEqual(
      normalizeCcrConfig({ minChars: value, retrievalRampFactor: value }),
      normalizeCcrConfig(null)
    );
  }
});
