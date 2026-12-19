import assert from "node:assert/strict";
import test from "node:test";

import {
  computeFreeCatalogCounts,
  FREE_ACCESS_TYPES,
} from "../../open-sse/config/freeModelCatalog.counts.ts";

const membershipOf = () => ({ noAuth: false, oauth: true, webCookie: false });

test("empty catalog preserves all access keys in public order with zero counts", () => {
  const { byAccess } = computeFreeCatalogCounts({
    entries: [],
    membershipOf,
  }).providersWithFreeOffer;
  assert.deepEqual(Object.keys(byAccess), FREE_ACCESS_TYPES);
  assert.ok(Object.values(byAccess).every((count) => count === 0));
});

test("filtered tool accounts count providers independently of model duplicates", () => {
  const result = computeFreeCatalogCounts({
    membershipOf,
    includeAccess: ["tool-account"],
    entries: ["one", "one", "two"].map((provider) => ({
      provider,
      modelId: "shared",
      displayName: "Shared",
      monthlyTokens: 0,
      creditTokens: 0,
      freeType: "recurring-daily",
      poolKey: null,
      tos: "caution",
    })),
  });
  assert.deepEqual(result.providersWithFreeOffer.byAccess, {
    "api-key": 0,
    keyless: 0,
    "tool-account": 2,
    "web-chat": 0,
  });
  assert.equal(result.freeModels, 1);
});
