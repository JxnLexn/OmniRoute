import assert from "node:assert/strict";
import test from "node:test";

import { handleIdeogramImageGeneration } from "../../open-sse/handlers/imageGeneration/providers/ideogram.ts";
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
  model: "",
  provider: "ideogram",
  providerConfig: { baseUrl: "https://image.invalid" },
  body: { prompt: 123 },
  credentials: null,
  log: null,
};

test("Ideogram stringifies the prompt and defaults the model before handling empty results", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, request.providerConfig.baseUrl);
    assert.equal(
      init.body,
      JSON.stringify({ prompt: "123", aspect_ratio: "ASPECT_16_9", model: "V_3" })
    );
    return Response.json({ data: [] });
  });
  assert.deepEqual(await handleIdeogramImageGeneration(request), {
    success: false,
    status: 502,
    error: "No images returned from Ideogram",
  });
});

test("Ideogram preserves HTTP errors", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("busy", { status: 429 }));
  assert.deepEqual(await handleIdeogramImageGeneration(request), {
    success: false,
    status: 429,
    error: "busy",
  });
});

test("Ideogram handles non-Error failures with a message", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Promise.reject({ message: "offline" }));
  assert.deepEqual(await handleIdeogramImageGeneration(request), {
    success: false,
    status: 502,
    error: "Image provider error: offline",
  });
});

test("Ideogram keeps null rejection reasons as TypeErrors", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Promise.reject(null));
  await assert.rejects(handleIdeogramImageGeneration(request), TypeError);
});
