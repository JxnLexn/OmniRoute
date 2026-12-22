import assert from "node:assert/strict";
import { test } from "node:test";

import { toProviderConnection } from "../../src/lib/db/providers/lazyConnectionView.ts";
import {
  getConnectionErrorPenalty,
  getConnectionRecencyPenalty,
} from "../../src/sse/services/p2cScoreTerms.ts";

test("recency penalties drop at the exact age thresholds", (t) => {
  const now = Date.parse("2026-01-01T12:00:00Z");
  t.mock.method(Date, "now", () => now);
  for (const [age, penalty] of [
    [14999, 3],
    [15000, 2],
    [59999, 2],
    [60000, 1],
    [299999, 1],
    [300000, 0],
  ]) {
    const lastUsedAt = new Date(now - age).toISOString();
    assert.equal(
      getConnectionRecencyPenalty(toProviderConnection({ lastUsedAt })),
      penalty,
      String(age)
    );
  }
});

test("missing and invalid timestamps carry no recency penalty", () => {
  for (const lastUsedAt of [null, "invalid"]) {
    assert.equal(getConnectionRecencyPenalty(toProviderConnection({ lastUsedAt })), 0);
  }
});

test("quota signals take precedence over server errors and add the last-error penalty only once", () => {
  for (const lastErrorType of [" RATE_LIMITED ", "Quota_Exhausted", "quota"]) {
    const connection = toProviderConnection({ lastErrorType, errorCode: 503, lastError: "busy" });
    assert.equal(getConnectionErrorPenalty(connection), 30);
  }
  assert.equal(getConnectionErrorPenalty(toProviderConnection({ errorCode: "429" })), 24);
});

test("status penalties distinguish access errors, server failures and ordinary client errors", () => {
  for (const [errorCode, penalty] of [
    [401, 18],
    [403, 18],
    [499, 0],
    [500, 10],
  ]) {
    assert.equal(
      getConnectionErrorPenalty(toProviderConnection({ errorCode })),
      penalty,
      String(errorCode)
    );
  }
  assert.equal(
    getConnectionErrorPenalty(toProviderConnection({ lastErrorSource: " OAuth ", errorCode: 502 })),
    18
  );
});
