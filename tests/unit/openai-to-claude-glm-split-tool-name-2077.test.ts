import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";

import { openaiToClaudeResponse } from "../../open-sse/translator/response/openai-to-claude.ts";

// Regression guard for GLM 5.2 (and similar OpenAI-compatible upstreams) that stream a
// tool call's `id` and `function.name` across SEPARATE SSE delta chunks. The Claude SSE
// protocol cannot patch a `content_block_start` after it is emitted, so the translator
// must DEFER `content_block_start` until the tool name has arrived. Previously the block
// was emitted immediately on the id-only chunk with an empty name, and the later
// name-only chunk was silently dropped — Claude Code then rejected the tool_use with
// "No such tool available:" / empty tool name. Ported from decolua/9router#2077.

function createState() {
  return { toolCalls: new Map<number, { id: string; name: string }>() };
}

const typedEvent = z.looseObject({ type: z.string() });
const eventBatch = z.array(typedEvent);
const toolStart = z.object({ id: z.string(), name: z.string() });

function collectToolEvents(batches: readonly unknown[]) {
  const starts: z.infer<typeof toolStart>[] = [];
  const fragments: string[] = [];
  for (const batch of batches) {
    for (const event of eventBatch.parse(batch ?? [])) {
      if (event.type === "content_block_start") {
        const block = typedEvent.parse(event.content_block);
        if (block.type === "tool_use") starts.push(toolStart.parse(block));
      }
      if (event.type === "content_block_delta") {
        const delta = typedEvent.parse(event.delta);
        if (delta.type === "input_json_delta") fragments.push(z.string().parse(delta.partial_json));
      }
    }
  }
  return { starts, args: fragments.join("") };
}

test("#2077: GLM streams tool id then name in separate chunks — content_block_start carries the real name", () => {
  const state = createState();

  // Chunk 1: id only, no function.name yet (GLM 5.2 behavior).
  const c1: unknown = openaiToClaudeResponse(
    {
      id: "chatcmpl-glm",
      model: "glm/glm-5.2",
      choices: [
        {
          index: 0,
          delta: { tool_calls: [{ index: 0, id: "call_glm_1", type: "function" }] },
          finish_reason: null,
        },
      ],
    },
    state
  );
  assert.deepEqual(collectToolEvents([c1]).starts, [], "wait for the tool name");

  // Chunk 2: function.name only, no id, no arguments.
  const c2: unknown = openaiToClaudeResponse(
    {
      id: "chatcmpl-glm",
      model: "glm/glm-5.2",
      choices: [
        {
          index: 0,
          delta: { tool_calls: [{ index: 0, function: { name: "get_weather" } }] },
          finish_reason: null,
        },
      ],
    },
    state
  );
  // Chunk 3: arguments.
  const c3: unknown = openaiToClaudeResponse(
    {
      id: "chatcmpl-glm",
      model: "glm/glm-5.2",
      choices: [
        {
          index: 0,
          delta: { tool_calls: [{ index: 0, function: { arguments: '{"city":"SP"}' } }] },
          finish_reason: null,
        },
      ],
    },
    state
  );
  const cEnd: unknown = openaiToClaudeResponse(
    {
      id: "chatcmpl-glm",
      model: "glm/glm-5.2",
      choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }],
    },
    state
  );

  const { starts, args } = collectToolEvents([c1, c2, c3, cEnd]);

  assert.equal(starts.length, 1, "exactly one tool_use content_block_start");
  assert.equal(starts[0].name, "get_weather", "tool name must be captured (not empty)");
  assert.equal(starts[0].id, "call_glm_1", "tool id preserved");

  // Arguments must still be delivered (the name-only chunk must not swallow them).
  assert.equal(args, '{"city":"SP"}');
});

test("#2077 no-regression: id+name+arguments in one chunk still emits a single named start", () => {
  const state = createState();
  const c1: unknown = openaiToClaudeResponse(
    {
      id: "chatcmpl-x",
      model: "openai/gpt-4",
      choices: [
        {
          index: 0,
          delta: {
            tool_calls: [
              {
                index: 0,
                id: "call_1",
                type: "function",
                function: { name: "search", arguments: '{"q":"hi"}' },
              },
            ],
          },
          finish_reason: null,
        },
      ],
    },
    state
  );
  const cEnd: unknown = openaiToClaudeResponse(
    {
      id: "chatcmpl-x",
      model: "openai/gpt-4",
      choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }],
    },
    state
  );
  const { starts, args } = collectToolEvents([c1, cEnd]);
  assert.equal(starts.length, 1);
  assert.equal(starts[0].name, "search");
  assert.equal(starts[0].id, "call_1");
  assert.equal(args, '{"q":"hi"}');
});
