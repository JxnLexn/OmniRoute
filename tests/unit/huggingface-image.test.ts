import assert from "node:assert/strict";
import test from "node:test";

import { handleHuggingFaceImageGeneration } from "../../open-sse/handlers/imageGeneration/providers/huggingface.ts";
import { resetDbInstance } from "../../src/lib/db/core.ts";
import { waitForCallLogSaves } from "../../src/lib/usage/callLogs.ts";

test.after(async () => {
  try {
    assert.equal(await waitForCallLogSaves(5000), true);
  } finally {
    resetDbInstance();
  }
});

const request = {
  model: "example",
  provider: "huggingface",
  providerConfig: { baseUrl: "https://image.invalid" },
  body: { prompt: 123 },
  credentials: null,
  log: null,
};

test("binary image data is encoded with the submitted prompt", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://image.invalid/example");
    assert.equal(init.body, JSON.stringify({ inputs: "123" }));
    return new Response(new Uint8Array([0, 255, 1]));
  });
  const result = await handleHuggingFaceImageGeneration(request);
  assert.ok(result.success);
  assert.deepEqual(result.data.data, [{ b64_json: "AP8B", revised_prompt: "123" }]);
});

test("HTTP failure preserves the provider status", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("busy", { status: 429 }));
  assert.deepEqual(await handleHuggingFaceImageGeneration(request), {
    success: false,
    status: 429,
    error: "busy",
  });
});

test("transport failures accept thrown message objects and plain strings", async (t) => {
  let failure: unknown;
  t.mock.method(globalThis, "fetch", async () => {
    throw failure;
  });
  for (failure of [new Error("offline"), { message: "offline" }, "offline"]) {
    assert.deepEqual(await handleHuggingFaceImageGeneration(request), {
      success: false,
      status: 502,
      error: "Image provider error: offline",
    });
  }
});

test("nullish rejections still reject the handler with a TypeError", async (t) => {
  let failure: null | undefined;
  t.mock.method(globalThis, "fetch", async () => {
    throw failure;
  });
  for (failure of [null, undefined]) {
    await assert.rejects(handleHuggingFaceImageGeneration(request), TypeError);
  }
});
