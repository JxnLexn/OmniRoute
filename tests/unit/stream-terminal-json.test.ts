import assert from "node:assert/strict";
import test from "node:test";

import { createTerminalJsonObserver } from "../../open-sse/utils/streamTerminalJson.ts";

function observe(input: string) {
  const observer = createTerminalJsonObserver();
  for (const char of input) observer.note(char);
  return observer.finish();
}

test("only direct choices propagate a finish reason across chunk boundaries", () => {
  const nested = '{"choices":[{},{"delta":{"finish_reason":"stop"}},[],{"finish_reason":""}]}';
  assert.deepEqual(observe(nested), { valid: true, type: undefined, finishedChoice: false });
  const direct = '{"type":"chunk","choices":[{},{"finish_reason":"stop"},{"finish_reason":null}]}';
  assert.deepEqual(observe(direct), { valid: true, type: "chunk", finishedChoice: true });
});

test("incomplete keys and mismatched containers cannot prove a valid terminal", () => {
  for (const input of [
    '{"choices":[{"finish_reas',
    '{"choices":[{"finish_reason":"stop"]}',
    '{"choices":[{"finish_reason":"stop"}]}]',
    '{"choices":[{"finish_reason":"stop"}]',
  ]) {
    assert.equal(observe(input).valid, false, input);
  }
});
