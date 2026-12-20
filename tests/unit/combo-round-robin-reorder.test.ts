import assert from "node:assert/strict";
import test from "node:test";

import {
  getStickyRoundRobinStartIndex,
  recordStickyRoundRobinSuccess,
  rrCounters,
  rrStickyTargets,
} from "../../open-sse/services/combo/rrState.ts";
import type { ResolvedComboTarget } from "../../open-sse/services/combo/types.ts";

function target(key: string): ResolvedComboTarget {
  return {
    kind: "model",
    stepId: key,
    executionKey: key,
    modelStr: `test/${key}`,
    provider: "test",
    providerId: null,
    connectionId: null,
    weight: 1,
    label: null,
  };
}

test("round-robin follows a sticky target moved to index zero until its batch finishes", (t) => {
  const name = "reordered-sticky-targets";
  t.after(() => {
    rrCounters.delete(name);
    rrStickyTargets.delete(name);
  });
  const a = target("a");
  const b = target("b");
  rrCounters.set(name, 1);
  recordStickyRoundRobinSuccess(name, b, 2, [a, b]);

  const reordered = [target("b"), a];
  assert.deepEqual(getStickyRoundRobinStartIndex(name, reordered, 2), {
    startIndex: 0,
    counter: 1,
  });
  recordStickyRoundRobinSuccess(name, reordered[0], 2, reordered);
  assert.deepEqual(getStickyRoundRobinStartIndex(name, reordered, 2), {
    startIndex: 1,
    counter: 1,
  });
});
