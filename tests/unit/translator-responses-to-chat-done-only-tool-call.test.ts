import test from "node:test";
import assert from "node:assert/strict";

import { z } from "zod";

const { openaiResponsesToOpenAIResponse } =
  await import("../../open-sse/translator/response/openai-responses.ts");
const { initState } = await import("../../open-sse/translator/index.ts");
const { FORMATS } = await import("../../open-sse/translator/formats.ts");

test.after(async () => {
  const { resetDbInstance } = await import("../../src/lib/db/core.ts");
  resetDbInstance();
});

type ToolItem = {
  type: "function_call";
  id: string;
  call_id: string;
  name: string;
  arguments: string;
};
type ToolEvent = {
  type: "response.output_item.added" | "response.output_item.done";
  output_index: number;
  item: ToolItem;
};

const toolDelta = z.looseObject({
  index: z.number(),
  id: z.string().optional(),
  type: z.string().optional(),
  function: z
    .looseObject({ name: z.string().optional(), arguments: z.string().optional() })
    .optional(),
});
const chunk = z.object({
  choices: z
    .array(z.object({ delta: z.object({ tool_calls: z.array(toolDelta).optional() }).optional() }))
    .optional(),
});

function toolCallDeltas(events: readonly (ToolEvent | typeof completed)[]) {
  const state = initState(FORMATS.OPENAI);
  const out: z.infer<typeof chunk>[] = [];
  for (const event of [...events, null]) {
    const result: unknown = openaiResponsesToOpenAIResponse(event, state);
    if (result) out.push(...z.array(chunk).parse(Array.isArray(result) ? result : [result]));
  }
  return out.flatMap((chunk) => chunk.choices?.[0]?.delta?.tool_calls || []);
}

const completed = {
  type: "response.completed",
  response: { status: "completed", output: [], usage: { input_tokens: 1, output_tokens: 1 } },
} as const;

test("a function_call sent only in output_item.done gets its id, type and name", () => {
  const deltas = toolCallDeltas([
    {
      type: "response.output_item.done",
      output_index: 0,
      item: {
        type: "function_call",
        id: "fc_1",
        call_id: "call_1",
        name: "f",
        arguments: '{"a":1}',
      },
    },
    completed,
  ]);
  assert.deepEqual(
    deltas,
    [{ index: 0, id: "call_1", type: "function", function: { name: "f", arguments: '{"a":1}' } }],
    JSON.stringify(deltas)
  );
});

test("a function_call with output_item.added still sends its header once", () => {
  const item: ToolItem = {
    type: "function_call",
    id: "fc_1",
    call_id: "call_1",
    name: "f",
    arguments: "",
  };
  const deltas = toolCallDeltas([
    { type: "response.output_item.added", output_index: 0, item },
    {
      type: "response.output_item.done",
      output_index: 0,
      item: { ...item, arguments: '{"a":1}' },
    },
    completed,
  ]);
  assert.equal(deltas.filter((d) => d.id === "call_1").length, 1, JSON.stringify(deltas));
  assert.equal(deltas.map((d) => d.function?.arguments || "").join(""), '{"a":1}');
});
