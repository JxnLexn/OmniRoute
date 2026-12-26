import assert from "node:assert/strict";
import test from "node:test";
import {
  applyClaudeFeatureRecovery,
  type ClaudeFeatureRecoveryParams,
} from "../../open-sse/executors/base/claudeFeatureRecovery.ts";
import {
  applyHistoryRecovery,
  type HistoryRecoveryParams,
} from "../../open-sse/executors/base/historyRecovery.ts";

test("the same Claude request supports both recoveries but only feature recovery retries fast mode", async () => {
  const calls: RequestInit[] = [];
  const response = new Response(null, { status: 429 });
  const replacement = new Response(null, { status: 200 });
  const body = { model: "fixture", speed: "fast" };
  const request: HistoryRecoveryParams = {
    response,
    provider: "claude",
    url: "https://example.invalid/messages",
    body,
    dropped: new Set(),
    fetchOptions: { method: "POST" },
    log: null,
    serializeBody: async (value) => JSON.stringify(value),
    fetchFn: async (_url, options) => {
      calls.push(options);
      return replacement;
    },
  };
  const feature: ClaudeFeatureRecoveryParams = { ...request, skipUpstreamRetry: true };
  const featureOnlyKey: Exclude<keyof ClaudeFeatureRecoveryParams, keyof HistoryRecoveryParams> =
    "skipUpstreamRetry";
  assert.equal(feature[featureOnlyKey], true);
  assert.equal((await applyHistoryRecovery(request)).response, response);
  assert.equal((await applyClaudeFeatureRecovery(feature)).response, response);
  assert.equal(calls.length, 0);
  assert.equal(request.dropped.size, 0);

  const result = await applyClaudeFeatureRecovery(request);
  assert.equal(result.response, replacement);
  assert.deepEqual(result.body, { model: "fixture" });
  assert.deepEqual(calls, [{ method: "POST", body: JSON.stringify(result.body) }]);
  assert.deepEqual([...request.dropped], ["speed"]);
  assert.equal(body.speed, "fast");
});
