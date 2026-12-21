import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const dir = mkdtempSync(join(tmpdir(), "grok-responses-"));
process.env.DATA_DIR = dir;
const { handleGrokTranscription, handleGrokImageGeneration } =
  await import("../../open-sse/handlers/grokMedia.ts");
const { resetDbInstance } = await import("../../src/lib/db/core.ts");
const { closeCallLogSaves } = await import("../../src/lib/usage/callLogs.ts");
test.after(async () => {
  await closeCallLogSaves();
  resetDbInstance();
  rmSync(dir, { recursive: true, force: true });
});

const providerConfig = { baseUrl: "https://media.invalid" };
const credentials = { accessToken: "fixture" };
function transcribe() {
  return handleGrokTranscription(
    providerConfig,
    new Blob(["sample"]),
    "test",
    credentials,
    new FormData()
  );
}

test("preserves empty transcription text and additional response fields", async (t) => {
  const payload = { text: "", duration: 3 };
  t.mock.method(globalThis, "fetch", async () => Response.json(payload));
  const response = await transcribe();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), payload);
});

for (const [payload, status, expected, message] of [
  [null, 200, 502, "contained no text"],
  [{ text: 42 }, 200, 502, "contained no text"],
  [{ error: { message: "Nested" }, message: "Outer" }, 422, 422, "Nested"],
  [{ error: null, message: "Outer" }, 422, 422, "Outer"],
  [null, 503, 503, "Grok media upstream error"],
] as const) {
  test(`handles upstream HTTP ${status} with ${JSON.stringify(payload)}`, async (t) => {
    t.mock.method(globalThis, "fetch", async () => Response.json(payload, { status }));
    const response = await transcribe();
    assert.equal(response.status, expected);
    assert.ok((await response.text()).includes(message));
  });
}

test("rejects empty image arrays", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ data: [] }));
  const result = await handleGrokImageGeneration({
    model: "grok-imagine-image",
    providerConfig,
    credentials,
    body: { prompt: "sunset" },
  });
  assert.ok("status" in result);
  assert.equal(result.status, 502);
});
