import assert from "node:assert/strict";
import test from "node:test";

import { __test__ as zed, ZedHostedExecutor } from "../../open-sse/executors/zed-hosted.ts";
import { resetDbInstance } from "../../src/lib/db/core.ts";

test.after(() => resetDbInstance());

test("a Zed event takes priority even when null and paired with a status", () => {
  assert.deepEqual(zed.unwrapZedLine('data: {"event":null,"status":"failed"}\r'), { event: null });
  assert.deepEqual(zed.unwrapZedLine('{"status":{"stream_ended":{}}}'), {
    status: { stream_ended: {} },
  });
});

test("Zed preserves unwrapped JSON values and skips invalid frames", () => {
  for (const value of [false, null, 0, "text", [1, 2], { id: 1 }]) {
    assert.deepEqual(zed.unwrapZedLine(JSON.stringify(value)), { event: value });
  }
  assert.equal(zed.unwrapZedLine("data: {"), null);
  assert.deepEqual(zed.unwrapZedLine("data: [DONE]"), { done: true });
});

test("request adapters preserve unrelated entries when normalizing mixed arrays", () => {
  const request = {
    input: [null, 3, { role: "developer" }, { role: "user" }],
    safetySettings: [null, false, { threshold: "OFF" }],
  };
  assert.equal(zed.adaptResponsesRequestForZed(request), request);
  assert.equal(zed.adaptGeminiRequestForZed(request), request);
  assert.deepEqual(request.input, [null, 3, { role: "system" }, { role: "user" }]);
  assert.deepEqual(request.safetySettings, [null, false, { threshold: "BLOCK_NONE" }]);
});

test("string and externally tagged stream endings emit one DONE frame", async () => {
  for (const status of ["stream_ended", { stream_ended: null }, { stream_ended: {} }]) {
    const upstream = new Response(
      JSON.stringify({ status }) + "\n" + JSON.stringify({ status: "failed" }) + "\n"
    );
    const text = await zed.wrapZedCompletionStream(upstream, "anthropic", "demo").text();
    assert.equal(text.match(/data: \[DONE\]/g)?.length, 1);
    assert.doesNotMatch(text, /failed/);
  }
});

test("nested error codes and messages retain top-level precedence", () => {
  const executor = new ZedHostedExecutor();
  const response = new Response(null, { status: 503 });
  const error = { code: "nested", message: "retry" };
  assert.deepEqual(executor.parseError(response, JSON.stringify({ error })), {
    status: 503,
    message: "Zed nested: retry",
  });
  assert.deepEqual(
    executor.parseError(response, JSON.stringify({ code: "outer", message: "busy", error })),
    { status: 503, message: "Zed outer: busy" }
  );
});
