import assert from "node:assert/strict";
import { test } from "node:test";

import { handleBypassRequest } from "../../open-sse/utils/bypassHandler.ts";
import { resetDbInstance } from "../../src/lib/db/core.ts";

test.after(() => resetDbInstance());

const cli = "claude-cli/2.1.89";

test("title extraction requires the opening brace in the first assistant block", () => {
  const title = { role: "assistant", content: [{ type: "text", text: "{" }] };
  assert.ok(handleBypassRequest({ messages: [title] }, "gpt-4o", cli)?.success);
  assert.equal(
    handleBypassRequest({ messages: [{ ...title, content: "{" }] }, "gpt-4o", cli),
    null
  );
});

test("CLI warmup ignores non-text blocks and stays local to the CLI", () => {
  const body = {
    messages: [
      {
        role: "user",
        content: [
          { type: "image", text: "ignored" },
          { type: "text", text: "Warmup" },
        ],
      },
    ],
  };
  assert.ok(handleBypassRequest(body, "gpt-4o", cli)?.success);
  assert.equal(handleBypassRequest(body, "gpt-4o", "other"), null);
});

test("count requires a single user message", () => {
  const user = { role: "user", content: "count" };
  assert.ok(handleBypassRequest({ messages: [user] }, "gpt-4o", cli)?.success);
  assert.equal(handleBypassRequest({ messages: [user, user] }, "gpt-4o", cli), null);
});
