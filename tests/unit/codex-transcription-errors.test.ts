import assert from "node:assert/strict";
import test from "node:test";

import { AUDIO_TRANSCRIPTION_PROVIDERS } from "../../open-sse/config/audioRegistry.ts";
import { handleCodexTranscription } from "../../open-sse/handlers/codexTranscription.ts";

const provider = AUDIO_TRANSCRIPTION_PROVIDERS.codex;

function unreadableAudio(onRead: () => void) {
  class UnreadableFile extends File {
    override arrayBuffer(): Promise<ArrayBuffer> {
      onRead();
      return Promise.reject({ status: 418, message: "private read failure" });
    }
  }
  const form = new FormData();
  form.set("file", new UnreadableFile(["audio"], "clip.wav"));
  return form;
}

test("a plain object from a failed audio read cannot set the public status or message", async () => {
  let reads = 0;
  const response = await handleCodexTranscription(
    provider,
    unreadableAudio(() => {
      reads++;
    }),
    "transcribe",
    null,
    null
  );
  assert.equal(reads, 1);
  assert.equal(response.status, 502);
  const body: unknown = await response.json();
  assert.partialDeepStrictEqual(body, { error: { message: "Codex transcription failed" } });
  assert.doesNotMatch(JSON.stringify(body), /private read failure/);
});

test("a client abort takes precedence over conversion failures", async () => {
  let reads = 0;
  const response = await handleCodexTranscription(
    provider,
    unreadableAudio(() => {
      reads++;
    }),
    "transcribe",
    null,
    AbortSignal.abort("cancelled")
  );
  assert.equal(reads, 0);
  assert.equal(response.status, 499);
  assert.partialDeepStrictEqual(await response.json(), {
    error: { message: "Codex transcription cancelled" },
  });
});

test("a missing file keeps the transcription validation error", async () => {
  const response = await handleCodexTranscription(
    provider,
    new FormData(),
    "transcribe",
    null,
    null
  );
  assert.equal(response.status, 400);
  assert.partialDeepStrictEqual(await response.json(), {
    error: { message: "Codex transcription requires a non-empty audio file" },
  });
});
