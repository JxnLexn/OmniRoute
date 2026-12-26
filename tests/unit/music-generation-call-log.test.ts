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
const { handleGeminiMusicGeneration } =
  await import("../../open-sse/handlers/mediaGeneration/geminiMusic.ts");
const { handleMinimaxMusicGeneration } =
  await import("../../open-sse/handlers/mediaGeneration/minimaxMusic.ts");
const { handleMusicGeneration } = await import("../../open-sse/handlers/musicGeneration.ts");
const { handleSyntxMusicGeneration } = await import("../../open-sse/handlers/syntxAudio.ts");
hook.deregister();
const { resetDbInstance } = await import("../../src/lib/db/core.ts");
test.after(() => resetDbInstance());

for (const [provider, generate] of [
  ["gemini", handleGeminiMusicGeneration],
  ["minimax", handleMinimaxMusicGeneration],
] as const) {
  for (const success of [true, false]) {
    test(`${provider} logs music ${success ? "success without waiting" : "failure despite a rejected write"}`, async (t) => {
      calls.length = 0;
      const payload =
        provider === "gemini"
          ? {
              candidates: [
                { content: { parts: [{ inlineData: { mimeType: "audio/mp3", data: "YQ==" } }] } },
              ],
            }
          : { data: { audio: "61" } };
      let requestBody: unknown;
      t.mock.method(globalThis, "fetch", async (_url: unknown, init: RequestInit) => {
        requestBody = JSON.parse(String(init.body));
        return Response.json(success ? payload : {}, {
          status: success || provider === "gemini" ? 200 : 429,
        });
      });
      const result = await generate({
        provider,
        model: "music",
        providerConfig: { baseUrl: "https://music.invalid" },
        body: { prompt: "piano" },
        credentials: { apiKey: "test" },
        log: undefined,
      });
      assert.equal(result.success, success);
      const duration = calls[0]?.duration;
      assert.ok(typeof duration === "number" && duration >= 0);
      assert.deepEqual(calls, [
        {
          method: "POST",
          path: "/v1/music/generations",
          provider,
          model: provider + "/music",
          duration,
          ...(success
            ? { status: 200, responseBody: { audio_count: 1 } }
            : provider === "gemini"
              ? { status: 502, error: "Gemini Lyria returned no audio content" }
              : { status: 429, error: "MiniMax music generation failed (429)", requestBody }),
        },
      ]);
    });
  }
}
test("SYNTX omits responseBody on successful music calls", async () => {
  calls.length = 0;
  const payload = Buffer.from(
    JSON.stringify({ sub: "1", exp: Math.floor(Date.now() / 1000) + 3600 })
  ).toString("base64url");
  const model = "suno/chirp-v4";
  const result = await handleSyntxMusicGeneration({
    provider: "syntx",
    model,
    body: { prompt: "ocean" },
    credentials: { apiKey: "eyJhbGciOiJub25lIn0." + payload + ".x" },
    fetchImpl: async (input) => {
      const path = String(input);
      if (path.endsWith("/chats")) return Response.json({ uuid: "job" });
      if (path.includes("/messages"))
        return Response.json({
          messages: [
            {
              author_id: -1,
              message_object: [
                {
                  object_type: "audio",
                  object_url: "https://media.invalid/example.mp3",
                  completed: true,
                },
              ],
            },
          ],
        });
      return Response.json({ ok: true });
    },
  });
  assert.equal(result.success, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].model, "syntx/" + model);
  assert.equal(calls[0].status, 200);
  assert.equal("responseBody" in calls[0], false);
});

test("Kie logs the actual number of returned tracks", async (t) => {
  calls.length = 0;
  t.mock.method(globalThis, "fetch", async (url: string) =>
    Response.json({
      code: 200,
      data: String(url).includes("record-info")
        ? {
            status: "SUCCESS",
            response: {
              sunoData: [
                { audioUrl: "https://media.invalid/a.mp3" },
                { audioUrl: "https://media.invalid/b.mp3" },
              ],
            },
          }
        : { taskId: "job" },
    })
  );
  const result = await handleMusicGeneration({
    body: { model: "kie/V4", prompt: "ocean", poll_interval_ms: 1000 },
    credentials: { apiKey: "test" },
    log: null,
  });
  assert.equal(result.success, true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].responseBody, { audio_count: 2 });
});

test("Udio preserves the status and full failure while logging a bounded message", async (t) => {
  calls.length = 0;
  const error = "x".repeat(520);
  t.mock.method(globalThis, "fetch", async () => new Response(error, { status: 429 }));
  const result = await handleMusicGeneration({
    body: { model: "udio/udio-default", prompt: "ocean" },
    credentials: { apiKey: "test" },
    log: null,
  });
  assert.deepEqual(result, { success: false, status: 429, error });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].status, 429);
  assert.equal(calls[0].error, error.slice(0, 500));
  assert.equal("responseBody" in calls[0], false);
});
