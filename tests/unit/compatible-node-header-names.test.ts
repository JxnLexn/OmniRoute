import assert from "node:assert/strict";
import test from "node:test";

import {
  syncCompatibleHeaders,
  trackCompatibleHeaderOverrides,
} from "../../src/lib/providers/compatibleNodeHeaders.ts";

test("compatible providers track changed and previously overridden names in lowercase", () => {
  const existing = {
    customHeaders: { "X-Region": "west", "X-Mode": "fast", "X-Color": "red" },
    customHeaderOverrideNames: ["x-mode"],
  };
  const updated: Record<string, unknown> = {
    customHeaders: { "x-region": "west", "X-Mode": "fast", "X-Color": "blue" },
  };
  trackCompatibleHeaderOverrides("openai-compatible-example", updated, existing, updated);
  assert.deepEqual(updated.customHeaderOverrideNames, ["x-mode", "x-color"]);
});

test("sync refreshes inherited values while keeping explicit overrides", () => {
  const data = {
    customHeaders: { "X-Region": "west", "X-Mode": "fast" },
    customHeaderOverrideNames: ["x-mode"],
  };
  syncCompatibleHeaders(
    data,
    { "x-region": "west", "x-mode": "fast" },
    { "X-Region": "east", "X-Mode": "slow" }
  );
  assert.deepEqual(data.customHeaders, { "X-Region": "east", "X-Mode": "fast" });
  assert.deepEqual(data.customHeaderOverrideNames, ["x-mode"]);
});

test("sync clears the override list when only inherited headers remain", () => {
  const data: Record<string, unknown> = { customHeaders: { "X-Region": "west" } };
  syncCompatibleHeaders(data, { "X-Region": "west" }, {});
  assert.equal(data.customHeaderOverrideNames, undefined);
  assert.equal(data.customHeaders, undefined);
});
