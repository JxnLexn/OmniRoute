import assert from "node:assert/strict";
import test from "node:test";

import { scheduleQuotaCacheCleanup } from "../../../open-sse/services/quotaCacheCleanup.ts";

test("quota cleanup runs every five minutes and retains entries exactly five TTLs old", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: 1_000 });
  const cache = new Map([
    ["older", { fetchedAt: Date.now() - 1 }],
    ["boundary", { fetchedAt: Date.now() }],
  ]);
  scheduleQuotaCacheCleanup(cache, 60_000);

  t.mock.timers.tick(299_999);
  assert.equal(cache.size, 2);
  t.mock.timers.tick(1);
  assert.deepEqual([...cache.keys()], ["boundary"]);
  t.mock.timers.tick(300_000);
  assert.equal(cache.size, 0);
});
