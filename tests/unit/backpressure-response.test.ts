import assert from "node:assert/strict";
import test from "node:test";

import { acquireConnectionSlot } from "../../src/sse/utils/backpressure.ts";

test("a response without Content-Type frees its slot before the body is read", async (t) => {
  const previous = process.env.OMNI_MAX_CONCURRENT_CONNECTIONS;
  t.after(() => {
    if (previous === undefined) delete process.env.OMNI_MAX_CONCURRENT_CONNECTIONS;
    else process.env.OMNI_MAX_CONCURRENT_CONNECTIONS = previous;
  });
  process.env.OMNI_MAX_CONCURRENT_CONNECTIONS = "1";

  const slot = acquireConnectionSlot();
  assert.ok("releaseAfter" in slot);
  t.after(slot.release);
  assert.equal(acquireConnectionSlot().shouldReject, true);

  const response = new Response(Uint8Array.of(42));
  assert.equal(response.headers.has("content-type"), false);
  assert.equal(slot.releaseAfter(response), response);

  const next = acquireConnectionSlot();
  assert.ok("release" in next);
  t.after(next.release);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), Uint8Array.of(42));
});
