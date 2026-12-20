import { z } from "zod";
import test from "node:test";
import assert from "node:assert/strict";

// Regression guard for the Responses-API streaming-protocol bug where native
// reasoning (`delta.reasoning_content`, no <think> tags) opened a reasoning
// item that was never closed before the message content, and the message
// reused the reasoning item's output_index — producing a protocol-invalid
// stream. After the fix, reasoning is closed at the top of the content/
// tool_calls handlers and the message is routed to `reasoningIndex + 1`.

const { createResponsesApiTransformStream } =
  await import("../../open-sse/transformer/responsesTransformer.ts");
const { openaiToOpenAIResponsesResponse } =
  await import("../../open-sse/translator/response/openai-responses.ts");
const { initState } = await import("../../open-sse/translator/index.ts");
const { FORMATS } = await import("../../open-sse/translator/formats.ts");

test.after(async () => {
  const { resetDbInstance } = await import("../../src/lib/db/core.ts");
  resetDbInstance();
});

const encoder = new TextEncoder();
const decoder = new TextDecoder();

async function runTransformStream(chunks: readonly string[]) {
  const stream = createResponsesApiTransformStream(null);
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();

  const output: string[] = [];
  const readerTask = (async () => {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      assert.ok(value instanceof Uint8Array);
      output.push(decoder.decode(value));
    }
  })();

  for (const chunk of chunks) {
    await writer.write(encoder.encode(chunk));
  }
  await writer.close();
  await readerTask;

  return output.join("");
}

const itemSchema = z.object({
  type: z.string(),
  name: z.string().optional(),
  call_id: z.string().optional(),
  content: z.array(z.object({ text: z.string() })).optional(),
});
const eventSchema = z.object({
  event: z.string().nullable(),
  data: z
    .object({
      item: itemSchema.optional(),
      output_index: z.number().optional(),
      response: z.object({ output: z.array(itemSchema).optional() }).optional(),
    })
    .nullable(),
});
type ResponseEvent = z.infer<typeof eventSchema>;

function parseSseOutput(output: string) {
  return output
    .trim()
    .split("\n\n")
    .map((entry) => {
      const lines = entry.split("\n");
      const eventLine = lines.find((line) => line.startsWith("event: "));
      const dataLine = lines.find((line) => line.startsWith("data: "));
      const raw = dataLine?.slice("data: ".length);
      const data: unknown = raw && raw !== "[DONE]" ? JSON.parse(raw) : null;
      return eventSchema.parse({ event: eventLine?.slice("event: ".length) ?? null, data });
    });
}

function assertReasoningOrder(events: ResponseEvent[]) {
  // The reasoning item must be closed (output_item.done with a reasoning item)
  // BEFORE the first message output_item.added is emitted.
  const reasoningDoneIdx = events.findIndex(
    (e) => e.event === "response.output_item.done" && e.data?.item?.type === "reasoning"
  );
  const messageAddedIdx = events.findIndex(
    (e) => e.event === "response.output_item.added" && e.data?.item?.type === "message"
  );

  assert.ok(reasoningDoneIdx >= 0, "reasoning item must be closed");
  assert.ok(messageAddedIdx >= 0, "message item must be added");
  assert.ok(
    reasoningDoneIdx < messageAddedIdx,
    "reasoning must be closed before message content begins"
  );

  // Reasoning lives at output_index 0; the message must NOT reuse it.
  const reasoningIndex = events.find(
    (e) => e.event === "response.output_item.added" && e.data?.item?.type === "reasoning"
  )?.data?.output_index;
  const messageIndex = events[messageAddedIdx].data?.output_index;

  assert.equal(reasoningIndex, 0);
  assert.equal(messageIndex, reasoningIndex + 1);
}

function assertMixedToolCall(events: ResponseEvent[]) {
  const addedToolCall = events.find(
    (event) =>
      event.event === "response.output_item.added" && event.data?.item?.type === "function_call"
  );
  const completed = events.find((event) => event.event === "response.completed");

  assert.ok(addedToolCall?.data?.item, "tool call must be emitted from the mixed chunk");
  assert.equal(addedToolCall.data.item.call_id, "call_mixed");
  assert.equal(addedToolCall.data.item.name, "lookup");
  assert.ok(
    completed?.data?.response?.output,
    "the terminal marker must still complete the response"
  );
  assert.ok(
    completed.data.response.output.some((item) => item.type === "reasoning"),
    "the reasoning item must remain in the completed response"
  );
  assert.equal(
    completed.data.response.output.find((item) => item.type === "function_call")?.call_id,
    "call_mixed"
  );
}

test("transformer: native reasoning is closed before message content and uses a distinct output_index", async () => {
  const output = await runTransformStream([
    'data: {"id":"chatcmpl_1","choices":[{"index":0,"delta":{"reasoning_content":"thinking"}}]}\n\n',
    'data: {"choices":[{"index":0,"delta":{"content":"answer"}}]}\n\n',
    'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n',
  ]);

  const events = parseSseOutput(output);
  assertReasoningOrder(events);

  // The completed snapshot should carry both items at distinct indices.
  const completed = events.find((e) => e.event === "response.completed")?.data?.response;
  assert.ok(completed?.output);
  assert.equal(completed.output[0].type, "reasoning");
  assert.equal(completed.output[1].type, "message");
  assert.equal(completed.output[1].content?.[0].text, "answer");
});

test("translator: native reasoning is closed before message content and uses a distinct output_index", () => {
  const state = initState(FORMATS.OPENAI_RESPONSES);
  const events: ResponseEvent[] = [];
  const chunks = [
    {
      id: "chatcmpl-1",
      model: "gpt-4.1",
      choices: [{ index: 0, delta: { reasoning_content: "thinking" }, finish_reason: null }],
    },
    {
      id: "chatcmpl-1",
      model: "gpt-4.1",
      choices: [{ index: 0, delta: { content: "answer" }, finish_reason: null }],
    },
    {
      id: "chatcmpl-1",
      model: "gpt-4.1",
      choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
    },
  ];
  for (const chunk of chunks) {
    const result = openaiToOpenAIResponsesResponse(chunk, state);
    if (result) events.push(...z.array(eventSchema).parse(result));
  }

  assertReasoningOrder(events);
});

test("transformer: a textual reasoning chunk does not swallow its tool call", async () => {
  const output = await runTransformStream([
    'data: {"id":"chatcmpl-mixed","model":"deepseek-ai/DeepSeek-R1","choices":[{"index":0,"delta":{"content":"<think>plan before calling","tool_calls":[{"index":0,"id":"call_mixed","function":{"name":"lookup","arguments":"{\\"q\\":\\"x\\"}"}}]},"finish_reason":"tool_calls"}]}' +
      "\n\n",
    "data: [DONE]\n\n",
  ]);

  assertMixedToolCall(parseSseOutput(output));
});

test("translator: a textual reasoning chunk does not swallow its tool call", () => {
  const state = initState(FORMATS.OPENAI_RESPONSES);
  const mixedChunk = {
    id: "chatcmpl-mixed",
    model: "deepseek-ai/DeepSeek-R1",
    choices: [
      {
        index: 0,
        delta: {
          content: "<think>plan before calling",
          tool_calls: [
            {
              index: 0,
              id: "call_mixed",
              function: { name: "lookup", arguments: '{"q":"x"}' },
            },
          ],
        },
        finish_reason: "tool_calls",
      },
    ],
  };
  const events = [
    ...openaiToOpenAIResponsesResponse(mixedChunk, state),
    ...openaiToOpenAIResponsesResponse(null, state),
  ];

  assertMixedToolCall(z.array(eventSchema).parse(events));
});
