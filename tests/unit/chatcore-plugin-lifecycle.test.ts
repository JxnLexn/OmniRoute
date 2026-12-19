import assert from "node:assert/strict";
import test from "node:test";

import { runPluginOnRequestHook } from "../../open-sse/handlers/chatCore/pluginOnRequest.ts";
import {
  runPluginOnResponseHook,
  runPluginOnStreamCompleteHook,
} from "../../open-sse/handlers/chatCore/pluginOnResponse.ts";
import { registerHook, unregisterHooks } from "../../src/lib/plugins/hooks.ts";

const plugin = "test-chat-lifecycle";
const request = {
  requestId: "req",
  provider: "test",
  model: "model",
  body: { messages: [] },
  apiKeyInfo: null,
};
test.afterEach(() => unregisterHooks(plugin));

test("metadata follows the same header snapshot across attempts without leaking into other requests", async () => {
  const headers = { "x-test": "trace" };
  const observed: unknown[] = [];
  registerHook("onRequest", plugin, async () => ({ metadata: { trace: "first" } }));
  registerHook("onResponse", plugin, async (payload) => {
    const ctx = payload as Record<string, unknown>;
    observed.push([ctx.requestId, ctx.metadata, "log" in ctx]);
  });
  await runPluginOnRequestHook({ ...request, headers, log: {} });
  for (const [requestId, snapshot] of [
    ["retry", headers],
    ["unrelated", { ...headers }],
  ] as const) {
    await runPluginOnResponseHook({
      ...request,
      requestId,
      headers: snapshot,
      response: { status: 200, streamed: true },
    });
  }
  assert.deepEqual(observed, [
    ["retry", { trace: "first" }, false],
    ["unrelated", {}, false],
  ]);
});

test(
  "response and completion dispatch without waiting for plugin work",
  { timeout: 3000 },
  async () => {
    const started: string[] = [];
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    for (const event of ["onResponse", "onStreamComplete"]) {
      registerHook(event, plugin, async () => {
        started.push(event);
        await pending;
      });
    }
    try {
      await runPluginOnResponseHook({ ...request, response: { status: 200, streamed: true } });
      await runPluginOnStreamCompleteHook({ ...request, status: 200, startTime: Date.now() });
      assert.deepEqual(started, ["onResponse", "onStreamComplete"]);
    } finally {
      release();
    }
  }
);

test("blocking logs once and context errors fail open with a debug message", async () => {
  const logs: unknown[][] = [];
  const log = {
    info: (...args: unknown[]) => logs.push(args),
    debug: (...args: unknown[]) => logs.push(args),
  };
  registerHook("onRequest", plugin, async () => ({ blocked: true }));
  const gate = await runPluginOnRequestHook({ ...request, log });
  assert.ok(gate.blocked);
  assert.equal(gate.response.status, 403);
  assert.deepEqual(
    await runPluginOnRequestHook({
      ...request,
      log,
      get body() {
        throw new Error("context unavailable");
      },
    }),
    { blocked: false }
  );
  assert.deepEqual(logs, [
    ["PLUGIN", "Request blocked by plugin"],
    ["PLUGIN", "onRequest hook error (non-fatal): context unavailable"],
  ]);
});
