import assert from "node:assert/strict";
import { test } from "node:test";

import { registerBuiltinCompressionEngines } from "../../../open-sse/services/compression/engines/index.ts";
import { applyOmniglyphSingleMode } from "../../../open-sse/services/compression/engines/omniglyphSingleMode.ts";
import {
  getEngineEntry,
  registerEngine,
  setEngineEnabled,
  unregisterCompressionEngine,
} from "../../../open-sse/services/compression/engines/registry.ts";

test("OmniGlyph passes the request through when its async engine is unavailable", async (t) => {
  registerBuiltinCompressionEngines();
  const original = getEngineEntry("omniglyph");
  assert.ok(original);
  t.after(() => {
    registerEngine(original.engine, original.config);
    setEngineEnabled("omniglyph", original.enabled);
  });

  const body = { messages: [{ role: "user", content: "Keep this message" }] };
  const expected = { body: structuredClone(body), compressed: false, stats: null };
  assert.equal(unregisterCompressionEngine("omniglyph"), true);
  assert.deepEqual(await applyOmniglyphSingleMode(body), expected);

  const syncOnly = {
    ...original.engine,
    apply(): never {
      assert.fail("Async-only mode must not invoke the synchronous adapter");
    },
  };
  delete syncOnly.applyAsync;
  registerEngine(syncOnly, original.config);
  assert.deepEqual(await applyOmniglyphSingleMode(body), expected);
});
