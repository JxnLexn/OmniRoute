import assert from "node:assert/strict";
import test from "node:test";

import { createTempDataDir } from "../_setup/tempDataDir";

const { cleanup } = createTempDataDir("omniroute-alibaba-models-");
test.after(cleanup);
const { getAlibabaFreeDrainedModels, mergeAlibabaFreeDrainedModels } =
  await import("../../open-sse/services/alibabaFreeTier.ts");
const { normalizeModelIdList } =
  await import("../../open-sse/services/alibabaFreeTierQuotaTypes.ts");

test("quota and drained model lists retain nonempty strings in their original order", () => {
  const values = [null, "a", "", 0, ["x"], " b ", false, "a"];
  const expected = ["a", " b ", "a"];
  assert.deepEqual(normalizeModelIdList(values), expected);
  assert.deepEqual(getAlibabaFreeDrainedModels({ alibabaFreeDrainedModels: values }), expected);
});

test("non-array model lists are ignored without discarding unrelated settings", () => {
  const settings = { alibabaFreeDrainedModels: "a", other: true };
  assert.deepEqual(getAlibabaFreeDrainedModels(settings), []);
  assert.deepEqual(mergeAlibabaFreeDrainedModels(settings, "b"), {
    other: true,
    alibabaFreeDrainedModels: ["b"],
  });
  assert.equal(settings.alibabaFreeDrainedModels, "a");
});
