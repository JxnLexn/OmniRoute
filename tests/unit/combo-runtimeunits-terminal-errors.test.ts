import assert from "node:assert/strict";
import test from "node:test";

import {
  createRuntimeUnitOutcomes,
  withRuntimeUnitOutcomes,
} from "../../open-sse/services/combo/runtimeUnitOutcomes.ts";

function twoFailures() {
  const outcomes = createRuntimeUnitOutcomes();
  for (const model of ["first", "second"]) {
    outcomes.failedUnitKeys.add(model);
    outcomes.entries.push({ model, status: 503, error: "unavailable", kind: "provider" });
  }
  return outcomes;
}

test("combo diagnostics leave unreadable or incomplete terminal error envelopes consumable", async () => {
  for (const body of ["not JSON", "null", "[]", '{"error":[]}', '{"error":{"message":42}}']) {
    const original = new Response(body, { status: 502 });
    const result = await withRuntimeUnitOutcomes(original, twoFailures());
    assert.strictEqual(result, original);
    assert.equal(await result.text(), body);
  }
});

test("combo diagnostics preserve exact context overflow responses for both client statuses", async () => {
  const body = '{"error":{"message":"context length exceeded","code":"context_length_exceeded"}}';
  for (const status of [400, 413]) {
    const original = new Response(body, {
      status,
      headers: { "content-type": "application/json" },
    });
    const result = await withRuntimeUnitOutcomes(original, twoFailures());
    assert.strictEqual(result, original);
    assert.equal(await result.text(), body);
  }
});

test("ordinary terminal errors combine both reasons and retain the original error code", async () => {
  const original = Response.json(
    { error: { message: "bad request", code: "invalid_input" } },
    { status: 400 }
  );
  const result = await withRuntimeUnitOutcomes(original, twoFailures());
  assert.equal(result.status, 400);
  const { error } = await result.json();
  assert.equal(error.code, "invalid_input");
  assert.match(error.message, /first.*second/s);
});
