import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const usage =
  "data:text/javascript," +
  encodeURIComponent(`
  export const calls = [];
  export function saveCallLog(entry) {
    calls.push(entry);
    return entry.status === 200 ? new Promise(() => {}) : Promise.reject(new Error("log unavailable"));
  }
`);
const hook = registerHooks({
  resolve(specifier, context, next) {
    return specifier === "@/lib/usageDb"
      ? { url: usage, shortCircuit: true }
      : next(specifier, context);
  },
});
const { calls } = (await import(usage)) as { calls: Array<Record<string, unknown>> };
const { handleDeepinfraVideoGeneration } =
  await import("../../open-sse/handlers/videoGeneration/deepinfraHandler.ts");
const { handleLeonardoVideoGeneration } =
  await import("../../open-sse/handlers/videoGeneration/leonardoHandler.ts");
const { handleDashscopeVideoGeneration } =
  await import("../../open-sse/handlers/videoGeneration/dashscopeHandler.ts");
const { handleSyntxVideoGeneration } =
  await import("../../open-sse/handlers/videoGeneration/syntxHandler.ts");
const { handleAdobeFireflyVideoGeneration } =
  await import("../../open-sse/handlers/videoGeneration/adobeFireflyHandler.ts");
const { handleXaiVideoGeneration } =
  await import("../../open-sse/handlers/videoGeneration/xaiGrokImagineHandler.ts");
const { handleMinimaxVideoGeneration } =
  await import("../../open-sse/handlers/videoGeneration/minimaxHandler.ts");
hook.deregister();
const { resetDbInstance } = await import("../../src/lib/db/core.ts");
test.after(() => resetDbInstance());

const args = {
  model: "wan",
  providerConfig: { baseUrl: "https://video.invalid" },
  body: { prompt: "ocean", poll_interval_ms: 1 },
  credentials: { apiKey: "test" },
  log: undefined,
};
const url = "https://video.invalid/movie.mp4";
test.beforeEach(() => {
  calls.length = 0;
});

function checkLog(
  provider: string,
  status: number,
  extra: Record<string, unknown>,
  model = args.model
) {
  const duration = calls[0]?.duration;
  assert.ok(typeof duration === "number" && duration >= 0);
  assert.deepEqual(calls, [
    {
      method: "POST",
      path: "/v1/videos/generations",
      provider,
      model: provider + "/" + model,
      status,
      duration,
      ...extra,
    },
  ]);
}

test("DeepInfra records elapsed time and video count without waiting for storage", async (t) => {
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  t.mock.method(globalThis, "fetch", async () => {
    now += 42;
    return Response.json({ video_url: url });
  });
  const result = await handleDeepinfraVideoGeneration({ ...args, provider: "deepinfra" });
  assert.equal(result.success, true);
  checkLog("deepinfra", 200, { responseBody: { videos_count: 1 } });
  assert.equal(calls[0].duration, 42);
});

test("DeepInfra returns the full error when the truncated log write rejects", async (t) => {
  const error = "x".repeat(520);
  t.mock.method(globalThis, "fetch", async () => Response.json({ error }, { status: 429 }));
  const result = await handleDeepinfraVideoGeneration({ ...args, provider: "deepinfra" });
  assert.deepEqual(result, { success: false, status: 429, error });
  checkLog("deepinfra", 429, { error: error.slice(0, 500) });
});

test("Leonardo omits an empty upstream error and preserves the HTTP status", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("", { status: 503 }));
  const result = await handleLeonardoVideoGeneration({ ...args, provider: "leonardo" });
  assert.deepEqual(result, { success: false, status: 503, error: "" });
  checkLog("leonardo", 503, {});
});

test("DashScope logs one video only after polling succeeds", async (t) => {
  let requests = 0;
  t.mock.method(globalThis, "fetch", async () => {
    assert.equal(calls.length, 0);
    return Response.json({
      output: ++requests === 1 ? { task_id: "job" } : { task_status: "SUCCEEDED", video_url: url },
    });
  });
  const result = await handleDashscopeVideoGeneration({ ...args, provider: "dashscope" });
  assert.equal(result.success, true);
  checkLog("dashscope", 200, { responseBody: { videos_count: 1 } });
});

test("SYNTX logs the qualified model without a response body", async () => {
  const model = "wan_video/wan-2.6";
  const payload = Buffer.from(
    JSON.stringify({ sub: "1", exp: Math.floor(Date.now() / 1000) + 3600 })
  ).toString("base64url");
  const result = await handleSyntxVideoGeneration({
    ...args,
    model,
    provider: "syntx",
    credentials: { apiKey: "eyJhbGciOiJub25lIn0." + payload + ".x" },
    fetchImpl: async (input) => {
      const path = String(input);
      if (path.endsWith("/chats")) return Response.json({ uuid: "job" });
      if (path.includes("/messages"))
        return Response.json({
          messages: [
            {
              author_id: -1,
              message_object: [{ object_type: "video", object_url: url, completed: true }],
            },
          ],
        });
      return Response.json({ ok: true });
    },
  });
  assert.equal(result.success, true);
  checkLog("syntx", 200, {}, model);
});

test("Firefly records an unsupported model without contacting the provider", async () => {
  const model = "firefly/gemini-omni-omni-flash";
  const result = await handleAdobeFireflyVideoGeneration({
    ...args,
    model,
    provider: "adobe-firefly",
    fetchImpl: async () => {
      throw new Error("unexpected fetch");
    },
  });
  assert.equal(result.status, 404);
  checkLog("adobe-firefly", 404, { error: "Unsupported Adobe Firefly video model" }, model);
});

test("MiniMax logs a rejected create request only once", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ base_resp: { status_code: 1002, status_msg: "busy" } }, { status: 429 })
  );
  const result = await handleMinimaxVideoGeneration({
    ...args,
    provider: "minimax",
    providerConfig: { ...args.providerConfig, models: [{ id: args.model }] },
  });
  assert.ok(result.success === false);
  assert.equal(result.status, 429);
  checkLog("minimax", 429, { error: result.error });
});

test("xAI logs the completed video count without waiting for persistence", async (t) => {
  let requests = 0;
  t.mock.method(globalThis, "fetch", async () =>
    Response.json(++requests === 1 ? { request_id: "job" } : { status: "done", video: { url } })
  );
  const result = await handleXaiVideoGeneration({
    ...args,
    provider: "xai",
    body: { prompt: "ocean", poll_interval_ms: 1000 },
  });
  assert.equal(result.success, true);
  assert.equal(requests, 2);
  checkLog("xai", 200, { responseBody: { videos_count: 1 } });
});
