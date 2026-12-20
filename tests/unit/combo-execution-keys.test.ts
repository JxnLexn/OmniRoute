import assert from "node:assert/strict";
import test from "node:test";

import { dedupeTargetsByExecutionKey } from "../../open-sse/services/combo/comboData.ts";
import type { ResolvedComboTarget } from "../../open-sse/services/combo/types.ts";

test("deduplication keeps the first occurrence and preserves other accounts for the same model", () => {
  const first: ResolvedComboTarget = {
    kind: "model",
    stepId: "primary",
    executionKey: "primary/account-a",
    modelStr: "test/model",
    provider: "test",
    providerId: null,
    connectionId: "account-a",
    weight: 1,
    label: null,
  };
  const sibling = { ...first, executionKey: "primary/account-b", connectionId: "account-b" };
  const repeated = { ...first, weight: 5 };

  assert.deepEqual(dedupeTargetsByExecutionKey([first, sibling, repeated]), [first, sibling]);
});
