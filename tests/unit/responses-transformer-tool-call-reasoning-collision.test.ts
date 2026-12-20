/**
 * Regression test for a tool call landing on the same `output_index` as a
 * preceding reasoning item in the Responses API stream.
 *
 * `emitToolCallAdded`/`closeToolCall` in responsesTransformer.ts used the
 * provider's raw Chat Completions `tool_calls[].index` directly as the
 * Responses API `output_index`. That index is scoped only to the tool_calls
 * array and legitimately restarts at 0 for the first tool call — but by the
 * time a tool call arrives, a reasoning item (and/or a text message) may
 * already have claimed output_index 0 (and 1). A client that tracks response
 * items by output_index (as the Responses API spec expects) then sees the
 * tool call's added/delta/done events land on an index it already marked
 * complete, and silently drops the tool call — producing an "incomplete
 * turn" that never dispatches the tool.
 *
 * Reported live: OpenClaw on combo `default` -> opencode-zen/big-pickle,
 * a reasoning block immediately followed by a function call in the same
 * turn (no text message in between).
 */

import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";

const { createResponsesApiTransformStream } =
  await import("../../open-sse/transformer/responsesTransformer.ts");

const encoder = new TextEncoder();
const decoder = new TextDecoder();

async function runTransformStream(chunks: readonly string[]) {
  const stream = createResponsesApiTransformStream();
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();

  const output: string[] = [];
  const readerTask = (async () => {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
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

const outputItem = z.object({
  type: z.string(),
  call_id: z.string().optional(),
  arguments: z.string().optional(),
});
const indexed = z.object({ output_index: z.number().int().nonnegative() });
const itemEvent = indexed.extend({ item: outputItem });
const completedEvent = z.object({ response: z.object({ output: z.array(outputItem) }) });

function parseSseOutput(output: string) {
  const added: z.infer<typeof itemEvent>[] = [];
  const callEvents: { event: string; index: number }[] = [];
  let completed: z.infer<typeof completedEvent> | undefined;
  for (const entry of output.trim().split("\n\n")) {
    const lines = entry.split("\n");
    const event = lines.find((line) => line.startsWith("event: "))?.slice("event: ".length);
    const data = lines.find((line) => line.startsWith("data: "))?.slice("data: ".length);
    switch (event) {
      case "response.output_item.added":
        assert.ok(data, event);
        added.push(itemEvent.parse(JSON.parse(data)));
        break;
      case "response.function_call_arguments.delta":
      case "response.function_call_arguments.done":
        assert.ok(data, event);
        callEvents.push({ event, index: indexed.parse(JSON.parse(data)).output_index });
        break;
      case "response.output_item.done": {
        assert.ok(data, event);
        const done = itemEvent.parse(JSON.parse(data));
        if (done.item.type === "function_call")
          callEvents.push({ event, index: done.output_index });
        break;
      }
      case "response.completed":
        assert.ok(data, event);
        assert.equal(completed, undefined, "duplicate response.completed event");
        completed = completedEvent.parse(JSON.parse(data));
        break;
    }
  }
  assert.ok(completed, "expected a response.completed event");
  return { added, callEvents, completed: completed.response };
}

test("tool call immediately after reasoning must not collide on output_index", async () => {
  const output = await runTransformStream([
    // Reasoning content — claims output_index 0.
    `data: {"id":"chatcmpl-collide","choices":[{"index":0,"delta":{"reasoning_content":"thinking..."}}]}\n\n`,
    // A tool call starts. The provider scopes tool_calls[].index to 0 for the
    // first (and only) call here, same as reasoning's own output_index.
    `data: {"id":"chatcmpl-collide","choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"call_1","function":{"name":"run","arguments":""}}]}}]}\n\n`,
    `data: {"id":"chatcmpl-collide","choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"function":{"arguments":"{\\"cmd\\":\\"ls\\"}"}}]}}]}\n\n`,
    `data: {"id":"chatcmpl-collide","choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}]}\n\n`,
  ]);

  const { added, callEvents, completed } = parseSseOutput(output);
  const reasoningAdded = added.find(({ item }) => item.type === "reasoning");
  const toolCallAdded = added.find(({ item }) => item.type === "function_call");

  assert.ok(reasoningAdded, "reasoning output_item.added must be emitted");
  assert.ok(toolCallAdded, "function_call output_item.added must be emitted");

  const reasoningIndex = reasoningAdded.output_index;
  const toolCallIndex = toolCallAdded.output_index;

  assert.notEqual(
    toolCallIndex,
    reasoningIndex,
    `function_call output_index (${toolCallIndex}) must not collide with reasoning's output_index (${reasoningIndex})`
  );

  // All function_call-related events for this call must share one consistent
  // output_index across added/delta/done — a client tracking by output_index
  // must be able to follow the whole lifecycle at a single index.
  for (const expected of [
    "response.function_call_arguments.delta",
    "response.function_call_arguments.done",
    "response.output_item.done",
  ]) {
    assert.ok(
      callEvents.some(({ event }) => event === expected),
      `missing ${expected}`
    );
  }
  for (const { event, index } of callEvents) {
    assert.equal(
      index,
      toolCallIndex,
      `event ${event} must use the same output_index as the tool call's added event`
    );
  }

  // response.completed output must contain both items at distinct indices.
  const reasoningItem = completed.output.find((item) => item.type === "reasoning");
  const funcItem = completed.output.find((item) => item.type === "function_call");
  assert.ok(reasoningItem, "completed output must include the reasoning item");
  assert.ok(funcItem, "completed output must include the function_call item");
  assert.equal(funcItem.call_id, "call_1");
  assert.equal(funcItem.arguments, '{"cmd":"ls"}');
});

test("multiple tool calls after reasoning use sequential output_index values, none colliding with reasoning", async () => {
  const output = await runTransformStream([
    `data: {"id":"chatcmpl-multi","choices":[{"index":0,"delta":{"reasoning_content":"planning"}}]}\n\n`,
    `data: {"id":"chatcmpl-multi","choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"call_a","function":{"name":"first","arguments":"{}"}}]}}]}\n\n`,
    `data: {"id":"chatcmpl-multi","choices":[{"index":0,"delta":{"tool_calls":[{"index":1,"id":"call_b","function":{"name":"second","arguments":"{}"}}]}}]}\n\n`,
    `data: {"id":"chatcmpl-multi","choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}]}\n\n`,
  ]);

  const { added } = parseSseOutput(output);
  const reasoning = added.find(({ item }) => item.type === "reasoning");
  assert.ok(reasoning, "expected a reasoning item");
  const reasoningIdx = reasoning.output_index;
  const funcIndices = added
    .filter(({ item }) => item.type === "function_call")
    .map((event) => event.output_index);

  assert.equal(funcIndices.length, 2);
  assert.ok(new Set(funcIndices).size === 2, "the two tool calls must not share an output_index");
  for (const fi of funcIndices) {
    assert.notEqual(fi, reasoningIdx, "no tool call may collide with the reasoning output_index");
  }
});
