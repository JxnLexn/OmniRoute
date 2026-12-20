import assert from "node:assert/strict";
import test from "node:test";

import { createSystemPreambleStripper } from "../../open-sse/utils/directivePreambleStripper.ts";

test("prose can transition to each supported tag across chunk boundaries", () => {
  for (const tag of ["analysis", "system-reminder", "summary"]) {
    const strip = createSystemPreambleStripper();
    assert.equal(strip("# Skill usage\nInstructions\n\n<"), "");
    assert.equal(strip(tag + ">echo</"), "");
    assert.equal(strip(tag + ">Answer"), "Answer");
    assert.equal(strip.flush(), "");
  }
});

test("a different closing tag leaves the original opener buffered until flush", () => {
  const strip = createSystemPreambleStripper();
  const text = "<summary>content</analysis>Answer";
  assert.equal(strip(text), "");
  assert.equal(strip.flush(), text);
});
