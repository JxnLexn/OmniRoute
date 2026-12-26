import assert from "node:assert/strict";
import test from "node:test";
import { openaiToOpenAIResponsesRequest } from "../../open-sse/translator/request/openai-responses.ts";

test("Responses input keeps multimodal user parts, assistant text and call results in order", () => {
  const result = openaiToOpenAIResponsesRequest(
    "gpt-4o",
    {
      messages: [
        {
          role: "user",
          content: [
            { type: "document", document: { url: "https://example.test/a.pdf", name: "omit.pdf" } },
            { type: "text", text: "Summarize" },
            { type: "image_url", image_url: { url: "https://example.test/a.png", detail: "low" } },
            { type: "file", file: { data: "data", filename: "keep.pdf" } },
          ],
        },
        {
          role: "assistant",
          content: [
            { type: "thinking", thinking: "hidden" },
            { type: "text", text: "Checking" },
            { type: "redacted_thinking", data: "hidden" },
          ],
          tool_calls: [
            { id: "call_1", type: "function", function: { name: "lookup", arguments: "{}" } },
            { id: "call_2", type: "custom", custom: { name: "render", input: "page" } },
          ],
        },
        { role: "tool", tool_call_id: "call_2", content: "rendered" },
        { role: "tool", tool_call_id: "call_1", content: "found" },
      ],
    },
    true,
    {}
  ) as { input: Record<string, unknown>[] };
  assert.deepEqual(
    result.input.map((item) => item.type),
    [
      "message",
      "message",
      "function_call",
      "custom_tool_call",
      "custom_tool_call_output",
      "function_call_output",
    ]
  );
  assert.deepEqual(result.input[0].content, [
    { type: "input_file", file_url: "https://example.test/a.pdf" },
    { type: "input_text", text: "Summarize" },
    { type: "input_image", image_url: "https://example.test/a.png", detail: "low" },
    { type: "input_file", file_data: "data", filename: "keep.pdf" },
  ]);
  assert.deepEqual(result.input[1].content, [{ type: "output_text", text: "Checking" }]);
  assert.deepEqual(
    result.input.slice(2).map((item) => item.call_id),
    ["call_1", "call_2", "call_2", "call_1"]
  );
});
