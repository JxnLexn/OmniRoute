import assert from "node:assert/strict";
import test from "node:test";

import {
  buildRedactedSummary,
  formatComboOutcomes,
  resolveComboTerminalCode,
  type ComboErrorEntry,
} from "../../open-sse/services/combo/comboErrorAggregation";

test("the compact summary keeps all five outcomes without an overflow count at the limit", () => {
  const entries = ["", "b", "c", "d", "e"].map((model, index) => ({ model, status: 500 + index }));
  assert.equal(buildRedactedSummary(entries), "unknown (500), b (501), c (502), d (503), e (504)");
});

test("a refusal detected before shortening the reason survives in both the label and terminal code", () => {
  const entry: ComboErrorEntry = {
    model: "oc/model",
    status: 403,
    error: "Request declined",
    kind: "auth",
    freeTierRefusal: true,
  };
  assert.match(
    formatComboOutcomes([entry]),
    /^oc\/model: access restriction .*Request declined \(HTTP 403\)$/
  );
  assert.equal(resolveComboTerminalCode([entry], 403), "FreeTierError");
  const sibling: ComboErrorEntry = { ...entry, model: "other/model", freeTierRefusal: false };
  assert.equal(resolveComboTerminalCode([sibling, entry], 403), undefined);
});
