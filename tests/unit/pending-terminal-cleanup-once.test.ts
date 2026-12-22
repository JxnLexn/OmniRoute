import assert from "node:assert/strict";
import test from "node:test";

import { createTempDataDir } from "../_setup/tempDataDir.ts";

const { cleanup } = createTempDataDir("pending-cleanup-once-");
const history = await import("../../src/lib/usage/usageHistory.ts");
const { clearPendingRequestOnce } = await import("../../open-sse/utils/pendingRequestCleanup.ts");

test.afterEach(() => history.clearPendingRequests());
test.after(async () => {
  await cleanup();
});

const model = "example";
const provider = "local";
const key = "example (local)";

test("duplicate cleanup without an ID leaves the other pending turn counted", () => {
  const request = { model, provider, connectionId: null };
  history.trackPendingRequest(model, provider, null, true);
  history.trackPendingRequest(model, provider, null, true);
  assert.equal(history.getPendingRequests().byModel[key], 2);

  const seen = { done: false };
  clearPendingRequestOnce(seen, request);
  assert.equal(history.getPendingRequests().byModel[key], 1);
  clearPendingRequestOnce(seen, request);
  assert.equal(history.getPendingRequests().byModel[key], 1);
});

test("indexed cleanup removes only the named turn even if a late callback carries a sibling ID", () => {
  const connectionId = "shared";
  const sibling = history.trackPendingRequest(model, provider, connectionId, true);
  const target = history.trackPendingRequest(model, provider, connectionId, true);
  assert.ok(sibling && target);
  const seen = { done: false };
  clearPendingRequestOnce(seen, { model, provider, connectionId, pendingRequestId: target });
  assert.equal(history.getPendingById().has(target), false);
  clearPendingRequestOnce(seen, { model, provider, connectionId, pendingRequestId: sibling });
  assert.equal(history.getPendingById().has(sibling), true);
  assert.equal(history.getPendingRequests().byAccount[connectionId][key], 1);
});
