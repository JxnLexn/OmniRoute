import assert from "node:assert/strict";
import test from "node:test";

import {
  normalizeToolSequence,
  replaceBodyStrings,
} from "../../open-sse/utils/strictChatHistory.ts";

test("mixed tool calls preserve call order when a late result fills an empty slot", () => {
  const assistant = { role: "assistant", tool_calls: [null, { id: "a" }, { id: 2 }, { id: "b" }] };
  const first = { role: "tool", tool_call_id: "a", content: "" };
  const second = { role: "tool", tool_call_id: "b", content: "second" };
  const updated = { ...first, content: "first" };
  const extra = { role: "tool", tool_call_id: "other", content: "extra" };
  const result = normalizeToolSequence([assistant, second, first, extra, updated, first]);
  assert.deepEqual(result, [assistant, updated, second, extra]);
  assert.equal(first.content, "");
});

test("nested replacements keep unchanged array branches by identity", () => {
  const untouched = [null, 1, false];
  const body = [untouched, [{ text: "old" }]];
  assert.equal(replaceBodyStrings(body, [["absent", "new"]]), body);
  const updated = replaceBodyStrings(body, [["old", "new"]]);
  assert.ok(Array.isArray(updated));
  assert.equal(updated[0], untouched);
  assert.deepEqual(updated, [untouched, [{ text: "new" }]]);
});
