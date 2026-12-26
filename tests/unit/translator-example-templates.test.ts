import assert from "node:assert/strict";
import { test } from "node:test";

import { getExampleTemplates } from "../../src/app/(dashboard)/dashboard/translator/exampleTemplates";

test("simple chat keeps localized instructions separate from the greeting in each API format", () => {
  const template = getExampleTemplates((key) => "localized:" + key).find(
    ({ id }) => id === "simple-chat"
  );
  assert.ok(template);
  const system = "localized:templatePayloads.simpleChat.system";
  const user = "localized:templatePayloads.simpleChat.userGreeting";
  const { openai, claude, gemini, "openai-responses": responses } = template.formats;
  assert.deepEqual(openai.messages, [
    { role: "system", content: system },
    { role: "user", content: user },
  ]);
  assert.equal(claude.system, system);
  assert.deepEqual(claude.messages, [{ role: "user", content: user }]);
  assert.deepEqual(gemini.systemInstruction, { parts: [{ text: system }] });
  assert.deepEqual(gemini.contents, [{ role: "user", parts: [{ text: user }] }]);
  assert.equal(responses.instructions, system);
  assert.equal(responses.input, user);
});
