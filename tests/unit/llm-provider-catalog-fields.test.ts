import assert from "node:assert/strict";
import test from "node:test";

import { APIKEY_PROVIDERS_COVERAGE_C3 as c3 } from "@/shared/constants/providers/apikey/coverage-c3";
import { APIKEY_PROVIDERS_COVERAGE_N3 as n3 } from "@/shared/constants/providers/apikey/coverage-n3";

test("LLM catalog defaults preserve literal aliases, discovery and distinct provider offers", () => {
  const aliases: ["edenai-run", "reflection-ai"] = [
    c3["edenai-run"].alias,
    n3["reflection-ai"].alias,
  ];
  assert.deepEqual(aliases, ["edenai-run", "reflection-ai"]);
  assert.equal(c3["edenai-run"].hasFree, false);
  assert.equal(n3["reflection-ai"].hasFree, true);
  assert.equal(c3.cometapi.riskNoticeVariant, "unofficial-service");
  assert.equal("riskNoticeVariant" in n3.wallaby, false);
  const rows = Object.values({ ...c3, ...n3 });
  assert.equal(new Set(rows.map((entry) => entry.serviceKinds)).size, rows.length);
  for (const entry of rows) {
    assert.equal(entry.id, entry.alias);
    assert.deepEqual(entry.serviceKinds, ["llm"]);
    assert.equal(entry.passthroughModels, true);
  }
});
