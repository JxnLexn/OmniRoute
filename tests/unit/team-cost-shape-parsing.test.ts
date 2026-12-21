import assert from "node:assert/strict";
import test from "node:test";

import { parseBillingShapeCounts } from "../../src/lib/usage/teamCostShapes.ts";

const counts = [1, 2, 3, 4, 5];
const tokens = { input: 1, output: 2, cacheRead: 3, cacheCreation: 4, reasoning: 5 };

test("retained shapes preserve legacy counts, zero costs and nullable billing metadata", () => {
  const data = {
    [JSON.stringify(counts)]: 2,
    [JSON.stringify([...counts, 0, null, "/chat", null])]: 1,
    [JSON.stringify([...counts, null, 0.25, null, "image"])]: 1,
  };
  assert.deepEqual(parseBillingShapeCounts(JSON.stringify(data), 4), {
    entries: [
      { shape: tokens, count: 2 },
      { shape: { ...tokens, providerCostUsd: 0, endpoint: "/chat", billingUnit: null }, count: 1 },
      {
        shape: { ...tokens, calculatedCostUsd: 0.25, endpoint: null, billingUnit: "image" },
        count: 1,
      },
    ],
    unpricedRequests: 0,
  });
});

test("invalid fields or incomplete totals invalidate the whole retained bucket", () => {
  for (const fields of [
    [...counts, null],
    [1, 2, 3, 4, 0.5],
    [...counts, -1, null, null, null],
    [...counts, null, "0", null, null],
    [...counts, null, null, {}, null],
    [...counts, null, null, null, 2],
  ]) {
    const data = { [JSON.stringify(counts)]: 1, [JSON.stringify(fields)]: 1 };
    assert.deepEqual(parseBillingShapeCounts(JSON.stringify(data), 2), {
      entries: [],
      unpricedRequests: 2,
      invalid: true,
    });
  }
  assert.equal(
    parseBillingShapeCounts(JSON.stringify({ [JSON.stringify(counts)]: 1 }), 2).invalid,
    true
  );
});
