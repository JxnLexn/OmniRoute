import assert from "node:assert/strict";
import test from "node:test";

import {
  bufferedResponsesFailure,
  readBufferedQuotaError,
} from "../../open-sse/handlers/chatCore/bufferedResponsesFailure.ts";

test("buffered quota codes and types work independently of message wording", () => {
  for (const error of [{ code: "INSUFFICIENT_QUOTA" }, { type: "usage_limit_reached" }]) {
    const failure = readBufferedQuotaError({ error: { ...error, message: "Try later" } });
    assert.equal(failure?.status, 429);
    assert.equal(failure?.code, error.code ?? "quota_exhausted");
  }
});

test("plain quota exhaustion gets a quota code while unrelated failures stay unclassified", () => {
  const failure = readBufferedQuotaError({ error: "Quota has been exhausted" });
  assert.equal(failure?.code, "quota_exhausted");
  assert.equal(failure?.status, 429);
  assert.equal(readBufferedQuotaError({ error: "Service unavailable" }), null);
});

test("invalid requests quoting quota text remain request errors", () => {
  assert.equal(
    readBufferedQuotaError({
      error: { type: "invalid_request_error", message: "Unsupported example: quota exceeded" },
    }),
    null
  );
});

test("buffered quota failures retain supplied headers and classification without a response object", () => {
  const headers = new Headers({ "retry-after": "30" });
  const responseBody = { error: "Quota exhausted" };
  const leg = bufferedResponsesFailure(
    { phase: "follow-up" },
    {
      responseBody,
      headers,
      provider: "fixture",
      model: "model",
      connectionId: "connection",
      startMs: Date.now(),
      startedAt: new Date().toISOString(),
    },
    {
      extractUsage: () => null,
      legError: (status, message) => ({
        success: false,
        status,
        error: message,
        response: new Response(null, { status }),
      }),
      buildReceipt: (_, params) => ({
        ...params,
        index: 1,
        provider: "fixture",
        serviceTier: null,
        computedCostUsd: null,
        toolCalls: [],
        clientVisible: false,
      }),
    }
  );
  assert.ok(leg);
  assert.equal(leg.result.upstreamHeaders, headers);
  assert.equal(leg.result.upstreamErrorBody, responseBody);
  assert.equal(leg.receipt.httpStatus, 429);
  assert.equal(leg.receipt.errorType, "quota_exhausted");
  assert.equal(leg.receipt.termination, "provider_error");
});
