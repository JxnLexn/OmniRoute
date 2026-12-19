import assert from "node:assert/strict";
import test from "node:test";

import { isCustomSpeechModel } from "../../open-sse/config/customSpeechModel.ts";

const speech = { id: "voice", apiFormat: "audio-speech", supportedEndpoints: ["audio-speech"] };

test("custom speech models require a nonblank string id and the speech format", () => {
  for (const value of [
    undefined,
    null,
    false,
    "voice",
    {},
    { ...speech, id: 1 },
    { ...speech, id: "  " },
    { ...speech, apiFormat: "chat" },
  ]) {
    assert.equal(isCustomSpeechModel(value), false);
  }
  const model = { ...speech, id: " voice ", name: null };
  assert.deepEqual(
    [speech, model].filter(isCustomSpeechModel).map(({ id }) => id),
    ["voice", " voice "]
  );
});

test("only a single speech endpoint qualifies a custom model", () => {
  for (const supportedEndpoints of [
    undefined,
    "audio-speech",
    [],
    [null],
    ["chat"],
    ["audio-speech", "chat"],
    ["audio-speech", "audio-speech"],
    { 0: "audio-speech", length: 1 },
  ]) {
    assert.equal(isCustomSpeechModel({ ...speech, supportedEndpoints }), false);
  }
});
