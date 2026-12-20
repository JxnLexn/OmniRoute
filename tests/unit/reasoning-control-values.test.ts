import assert from "node:assert/strict";
import test from "node:test";

import {
  normalizeDetectedReasoningControl,
  REASONING_CONTROL_DETECTION_SOURCE,
  REASONING_CONTROL_DETECTOR_VERSION,
  REASONING_CONTROL_MAX_MODELS,
} from "../../src/shared/reasoning/reasoningControl.ts";

const detection = {
  mode: "chat-template",
  source: REASONING_CONTROL_DETECTION_SOURCE,
  detectorVersion: REASONING_CONTROL_DETECTOR_VERSION,
  observedAt: "2026-01-01T00:00:00Z",
  endpointFingerprint: "fixture",
};

test("normalization copies valid backend entries including special model names", () => {
  const modelBackends = { ["__proto__"]: "vllm", constructor: "sglang", third: "llamacpp" };
  const result = normalizeDetectedReasoningControl({ ...detection, modelBackends });
  assert.ok(result);
  assert.deepEqual(result.modelBackends, modelBackends);
  assert.notEqual(result.modelBackends, modelBackends);
});

test("one invalid model or backend rejects the entire detection", () => {
  for (const modelBackends of [
    null,
    [],
    ["vllm"],
    {},
    { ok: "sglang", "": "vllm" },
    { ok: "vllm", other: "unknown" },
    { ok: "llamacpp", other: ["vllm"] },
  ]) {
    assert.equal(normalizeDetectedReasoningControl({ ...detection, modelBackends }), undefined);
  }
});

test("the model count limit is inclusive", () => {
  const modelBackends = Object.fromEntries(
    Array.from({ length: REASONING_CONTROL_MAX_MODELS }, (_, index): [string, string] => [
      String(index),
      "vllm",
    ])
  );
  assert.ok(normalizeDetectedReasoningControl({ ...detection, modelBackends }));
  assert.equal(
    normalizeDetectedReasoningControl({
      ...detection,
      modelBackends: { ...modelBackends, extra: "vllm" },
    }),
    undefined
  );
});
