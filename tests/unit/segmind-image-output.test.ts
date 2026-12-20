import assert from "node:assert/strict";
import test from "node:test";

import { handleSegmindImageGeneration } from "../../open-sse/handlers/imageGeneration/providers/segmind.ts";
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
  provider: "segmind",
  providerConfig: { baseUrl: "https://image.invalid/" },
  credentials: null,
  log: null,
};

test("Segmind defaults invalid dimensions and samples, keeping a zero seed and a numeric prompt", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://image.invalid/example");
    assert.equal(
      init.body,
      JSON.stringify({ prompt: "42", width: 1024, height: 1024, samples: 1, seed: 0 })
    );
    return new Response(new Uint8Array([0, 255, 1]), {
      headers: { "content-type": "application/octet-stream" },
    });
  });
  const result = await handleSegmindImageGeneration({
    ...request,
    body: { prompt: 42, size: "512x0", n: -1, seed: 0, negative_prompt: false },
  });
  assert.ok(result.success);
  assert.deepEqual(result.data.data, [
    { url: "data:image/jpeg;base64,AP8B", revised_prompt: "42" },
  ]);
});

test("Segmind keeps explicit dimensions and a negative prompt for base64 output", async (t) => {
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    assert.equal(
      init.body,
      JSON.stringify({ prompt: "", width: 320, height: 640, samples: 2, negative_prompt: "blur" })
    );
    return new Response(new Uint8Array([1, 2, 3]));
  });
  const result = await handleSegmindImageGeneration({
    ...request,
    body: {
      size: "320x640",
      n: "2",
      negative_prompt: "blur",
      seed: "1",
      response_format: "b64_json",
    },
  });
  assert.ok(result.success);
  assert.deepEqual(result.data.data, [{ b64_json: "AQID", revised_prompt: "" }]);
});
