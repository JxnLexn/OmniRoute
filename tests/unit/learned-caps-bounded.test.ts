import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Shared-process runs (--test-isolation=none) already isolate DATA_DIR: keep theirs, and only
// create and remove a directory when none is set.
const OWN_DATA_DIR = process.env.DATA_DIR
  ? null
  : fs.mkdtempSync(path.join(os.tmpdir(), "omniroute-learned-caps-lru-"));
if (OWN_DATA_DIR) process.env.DATA_DIR = OWN_DATA_DIR;

const maxTokens = await import("../../open-sse/services/learnedMaxTokensCaps.ts");
const thinking = await import("../../open-sse/services/learnedThinkingCaps.ts");
const effort = await import("../../open-sse/services/learnedReasoningEffortCaps.ts");

test.after(() => {
  maxTokens.__test_resetLearnedMaxTokensCaps();
  thinking.__test_resetLearnedThinkingCaps();
  effort.__test_resetLearnedReasoningEffortCaps();
  if (OWN_DATA_DIR) {
    fs.rmSync(OWN_DATA_DIR, { recursive: true, force: true });
    delete process.env.DATA_DIR;
  }
});

// Model names come from client requests, so each map needs a cap (same 1,000 as the estimator).
const EXTRA_MODELS = 1000;

test("learned max_tokens caps evict the oldest model and keep the newest", () => {
  maxTokens.__test_resetLearnedMaxTokensCaps();
  maxTokens.recordLearnedMaxTokensCap("prov", "model-0", 4096);
  for (let n = 1; n <= EXTRA_MODELS; n++)
    maxTokens.recordLearnedMaxTokensCap("prov", `model-${n}`, 4096);
  assert.equal(maxTokens.getLearnedMaxTokensCap("prov", "model-0"), null);
  assert.equal(maxTokens.getLearnedMaxTokensCap("prov", `model-${EXTRA_MODELS}`), 4096);
});

test("learned thinking caps evict the oldest model and keep the newest", () => {
  thinking.__test_resetLearnedThinkingCaps();
  thinking.recordLearnedThinkingCap("prov", "model-0", 40000);
  for (let n = 1; n <= EXTRA_MODELS; n++)
    thinking.recordLearnedThinkingCap("prov", `model-${n}`, 40000);
  assert.equal(thinking.getLearnedThinkingCap("prov", "model-0"), null);
  assert.equal(thinking.getLearnedThinkingCap("prov", `model-${EXTRA_MODELS}`), 32768);
});

test("learned reasoning-effort caps evict the oldest model and keep the newest", () => {
  effort.__test_resetLearnedReasoningEffortCaps();
  effort.recordLearnedReasoningEffort("prov", "model-0", ["low", "medium"]);
  for (let n = 1; n <= EXTRA_MODELS; n++) {
    effort.recordLearnedReasoningEffort("prov", `model-${n}`, ["low", "medium"]);
  }
  assert.equal(effort.getLearnedReasoningEffort("prov", "model-0"), null);
  assert.deepEqual(
    [...(effort.getLearnedReasoningEffort("prov", `model-${EXTRA_MODELS}`) ?? [])],
    ["low", "medium"]
  );
});

test("normalized keys keep thinking and effort entries independent across resets", () => {
  const cap = thinking.recordLearnedThinkingCap(" Example ", " Model/V1 ", 65536);
  assert.notEqual(cap, null);
  assert.equal(effort.getLearnedReasoningEffort("example", "model/v1"), null);
  effort.recordLearnedReasoningEffort("EXAMPLE", "model/v1", ["low"]);
  assert.equal(thinking.getLearnedThinkingCap("example", "MODEL/V1"), cap);
  thinking.__test_resetLearnedThinkingCaps();
  assert.equal(thinking.getLearnedThinkingCap("example", "model/v1"), null);
  assert.deepEqual(effort.getLearnedReasoningEffort(" Example ", " Model/V1 "), new Set(["low"]));
  assert.equal(effort.getLearnedReasoningEffort("example", "model/v2"), null);
});
