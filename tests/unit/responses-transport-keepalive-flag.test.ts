/**
 * RESPONSES_TRANSPORT_KEEPALIVE_ENABLED (#18312, default off). Off, timers keep sending the
 * spec-valid response.in_progress event; on, they send a blank line. Whether the blank line is safe
 * for clients whose idle watchdog resets only on dispatched events is an open owner decision.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { z } from "zod";

const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "omniroute-transport-keepalive-"));
process.env.DATA_DIR = TEST_DATA_DIR;
const FLAG = "RESPONSES_TRANSPORT_KEEPALIVE_ENABLED";
delete process.env[FLAG];

const { createSseHeartbeatTransform, isResponsesTransportKeepaliveEnabled } =
  await import("../../open-sse/utils/sseHeartbeat.ts");
const { buildRequestKeepaliveFrame } = await import("../../src/app/api/v1/responses/route.ts");
const { resetDbInstance } = await import("../../src/lib/db/core.ts");

test.afterEach(() => {
  delete process.env[FLAG];
});

test.after(() => {
  resetDbInstance();
  fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

const decode = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);

const intervalMs = 10;
const progressEvent = z.object({
  type: z.literal("response.in_progress"),
  response: z.object({ object: z.literal("response"), model: z.string().optional() }),
});

function readProgress(frame: string) {
  assert.match(frame, /^data: /);
  return progressEvent.parse(JSON.parse(frame.slice("data: ".length)));
}

async function firstTick(t: TestContext) {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const transform = createSseHeartbeatTransform({
    intervalMs,
    shape: "openai-responses-in-progress",
  });
  const reader = transform.readable.getReader();
  const writer = transform.writable.getWriter();
  t.mock.timers.tick(intervalMs);
  const { value } = await reader.read();
  await reader.cancel();
  writer.releaseLock();
  reader.releaseLock();
  return decode(value);
}

test("the flag defaults off", () => {
  assert.equal(isResponsesTransportKeepaliveEnabled(), false);
});

test("flag off: the timer sends the spec-valid response.in_progress event", async (t) => {
  const frame = await firstTick(t);
  readProgress(frame);
});

test("flag on: the timer sends only a blank line", async (t) => {
  process.env[FLAG] = "true";
  assert.equal(await firstTick(t), "\n\n");
});

test("flag off: the route's early keepalive is a per-request event for the request model", () => {
  const frame = decode(buildRequestKeepaliveFrame({ model: "fixture-model" }));
  const payload = readProgress(frame);
  assert.equal(payload.response.model, "fixture-model");
});

test("flag on: the route's early keepalive is a blank line", () => {
  process.env[FLAG] = "true";
  assert.equal(decode(buildRequestKeepaliveFrame({ model: "fixture-model" })), "\n\n");
});

test("flag off: a timer tick inside an event sends nothing, then resumes at the boundary", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const transform = createSseHeartbeatTransform({
    intervalMs,
    shape: "openai-responses-in-progress",
  });
  const writer = transform.writable.getWriter();
  const reader = transform.readable.getReader();
  const encode = (text: string) => new TextEncoder().encode(text);

  // The readable side has no buffer: each write settles only once its chunk is read.
  const send = async (text: string) => {
    const written = writer.write(encode(text));
    assert.equal(decode((await reader.read()).value), text);
    await written;
  };

  await send('data: {"type":"response.output_text.del');
  t.mock.timers.tick(intervalMs);
  await send('ta"}\n\n'); // the read asserts the tick above spliced nothing into the JSON
  t.mock.timers.tick(intervalMs);
  const { value } = await reader.read();
  assert.match(decode(value), /^data: \{"type":"response\.in_progress"/);
  await reader.cancel();
  writer.releaseLock();
  reader.releaseLock();
});
