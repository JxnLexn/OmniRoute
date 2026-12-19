import assert from "node:assert/strict";
import test from "node:test";

import { tryTlsSend } from "../../open-sse/utils/proxyFetchTlsTransport.ts";
import { activeTlsClient } from "../../open-sse/utils/proxyFetchTransportSupport.ts";

const target = "https://example.invalid/";
function send(options: RequestInit) {
  return tryTlsSend(target, options, target, undefined, null, null, {});
}

test("a non-Error rejection cannot trigger a second write", async (t) => {
  const fetch = t.mock.method(activeTlsClient, "fetch", async () => {
    throw "untrusted upstream detail";
  });
  await assert.rejects(send({ method: "POST", body: "test" }), {
    code: "TLS_FINGERPRINT_FAILED",
    message: "TLS fingerprint request failed; request is not safe to replay",
  });
  assert.equal(fetch.mock.callCount(), 1);
});

test("caller cancellation propagates the original failure", async (t) => {
  const controller = new AbortController();
  const failure = new Error("cancelled");
  t.mock.method(activeTlsClient, "fetch", async () => {
    controller.abort();
    throw failure;
  });
  await assert.rejects(send({ signal: controller.signal }), (error: unknown) => error === failure);
});
