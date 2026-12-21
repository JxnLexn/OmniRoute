import assert from "node:assert/strict";
import test from "node:test";

import {
  createGeminiToolCallIdPairing,
  createStableGeminiCallIdFactory,
} from "../../open-sse/translator/helpers/geminiToolCallIds.ts";

test("generated IDs skip both call and response IDs in mixed histories", () => {
  const contents = [
    null,
    { parts: false },
    {
      parts: [
        null,
        42,
        { functionCall: { id: "call_gemini_0" } },
        { functionResponse: { id: "call_gemini_2" } },
      ],
    },
  ];
  const next = createStableGeminiCallIdFactory(contents);
  assert.equal(next(), "call_gemini_1");
  assert.equal(next(), "call_gemini_3");
});

test("id-less replies prefer generated IDs in order and explicit replies consume their own call", () => {
  const pairing = createGeminiToolCallIdPairing(createStableGeminiCallIdFactory([]));
  const call = { name: "lookup" };
  pairing.beginContent({ role: "model", parts: [{ functionCall: call }] });
  assert.equal(pairing.callId({ ...call, id: "explicit" }), "explicit");
  const first = pairing.callId({ ...call, id: 42 });
  const second = pairing.callId({ ...call, id: "" });
  assert.notEqual(first, second);
  assert.equal(pairing.responseId(call), first);
  assert.equal(pairing.responseId({ ...call, id: "explicit" }), "explicit");
  assert.equal(pairing.responseId(call), second);
  assert.equal(pairing.responseId(call), "lookup");
});

test("a new call round discards stale IDs after a user turn", () => {
  const pairing = createGeminiToolCallIdPairing(createStableGeminiCallIdFactory([]));
  const call = { name: "lookup" };
  const model = { role: "model", parts: [null, false, { functionCall: call }] };
  pairing.beginContent(model);
  pairing.callId(call);
  pairing.beginContent({ role: "user", parts: [null] });
  pairing.beginContent(model);
  const current = pairing.callId(call);
  assert.equal(pairing.responseId(call), current);
});
