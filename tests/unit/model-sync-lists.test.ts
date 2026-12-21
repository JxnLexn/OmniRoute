import assert from "node:assert/strict";
import { test } from "node:test";

import { classifyModelSync } from "../../src/app/(dashboard)/dashboard/providers/[id]/hooks/modelImportWarning.ts";

test("sync filters mixed ID lists without trimming, deduplicating or reordering strings", () => {
  const addedModelIds = [null, "a", "", 0, " b ", ["nested"], "a"];
  const removedModelIds = [false, { id: "x" }, "old", ""];
  assert.deepEqual(classifyModelSync(true, 200, { addedModelIds, removedModelIds }), {
    kind: "synced",
    addedModelIds: ["a", " b ", "a"],
    removedModelIds: ["old"],
  });
});

test("skipped listings preserve warning text and reject array-like ID objects", () => {
  assert.deepEqual(
    classifyModelSync(true, 200, {
      skipped: "static",
      warning: " keep ",
      addedModelIds: { 0: "id", length: 1 },
    }),
    {
      kind: "no-listing",
      warning: " keep ",
      addedModelIds: [],
    }
  );
});
