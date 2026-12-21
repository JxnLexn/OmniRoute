import assert from "node:assert/strict";
import test from "node:test";

import { hoistLeadingSystemMessage } from "../../open-sse/translator/helpers/strictSystemHoist.ts";

test("strict system merging preserves metadata and text order across mixed parts", () => {
  const first = { role: "system", name: "initial", content: [{ type: "text", text: "one" }] };
  const user = { role: "user", content: "hello" };
  const later = {
    role: "system",
    content: [
      null,
      [],
      "ignored",
      { type: "image", text: "skip" },
      { type: "text", text: 2 },
      { type: "text", text: "three" },
    ],
  };
  const merged = hoistLeadingSystemMessage([first, user, later], "mimo");
  assert.deepEqual(merged, [{ ...first, content: "one\n2\nthree" }, user]);
  assert.equal(merged[1], user);
  assert.deepEqual(first.content, [{ type: "text", text: "one" }]);
});

test("no-op system merging retains the caller's message array", () => {
  const messages = [
    { role: "user", content: "hello" },
    { role: "system", content: [{ type: "text", text: "later" }] },
  ];
  assert.equal(hoistLeadingSystemMessage(messages, null), messages);
  const compliant = [...messages].reverse();
  assert.equal(hoistLeadingSystemMessage(compliant, "mimo"), compliant);
});
