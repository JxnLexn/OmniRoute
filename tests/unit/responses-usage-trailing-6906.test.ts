// Regression guard for #6906: response.completed must carry usage even when
// the upstream sends a trailing usage-only chunk AFTER the finish_reason chunk
// (the real-world OpenAI-compatible `stream_options.include_usage: true` order).
import test from "node:test";
import assert from "node:assert/strict";

import { z } from "zod";

import { openaiToOpenAIResponsesResponse } from "../../open-sse/translator/response/openai-responses.ts";
import { initState } from "../../open-sse/translator/index.ts";
import { FORMATS } from "../../open-sse/translator/formats.ts";
import { createResponsesApiTransformStream } from "../../open-sse/transformer/responsesTransformer.ts";

test.after(async () => {
  const { resetDbInstance } = await import("../../src/lib/db/core.ts");
  resetDbInstance();
});

type LiveChunk = {
  id: string;
  model: string;
  choices: { index: number; delta: { content?: string }; finish_reason: "stop" | null }[];
  usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number } | null;
};

const liveEvents = z.array(z.object({ event: z.string(), data: z.unknown() }));
const completedPayload = z.object({
  response: z.looseObject({
    usage: z.looseObject({
      input_tokens_details: z.looseObject({
        cached_tokens: z.number(),
        cache_creation_tokens: z.number().optional(),
      }),
    }),
  }),
});

function parseCompletedBlock(block: string) {
  const line = block.split("\n").find((line) => line.startsWith("data:"));
  assert.ok(line, "Missing response.completed data");
  return completedPayload.parse(JSON.parse(line.slice(5)));
}

function collectLiveTranslatorEvents(chunks: readonly (LiveChunk | null)[]) {
  const state = initState(FORMATS.OPENAI_RESPONSES);
  const events: z.infer<typeof liveEvents> = [];
  for (const chunk of chunks) {
    const result = openaiToOpenAIResponsesResponse(chunk, state);
    if (result) events.push(...liveEvents.parse(result));
  }
  return events;
}

test("BUG #6906: live translator — response.completed carries usage when the usage-only chunk arrives AFTER finish_reason", () => {
  const events = collectLiveTranslatorEvents([
    {
      id: "chatcmpl-1",
      model: "gpt-4.1",
      choices: [{ index: 0, delta: { content: "Hello" }, finish_reason: null }],
    },
    // finish_reason chunk arrives BEFORE the usage-only chunk (real-world order)
    {
      id: "chatcmpl-1",
      model: "gpt-4.1",
      choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
      usage: null,
    },
    // trailing usage-only chunk per stream_options.include_usage=true semantics
    {
      id: "chatcmpl-1",
      model: "gpt-4.1",
      choices: [],
      usage: { prompt_tokens: 2249, completion_tokens: 123, total_tokens: 2372 },
    },
  ]);

  const completedEvent = events.find((event) => event.event === "response.completed");
  assert.ok(completedEvent, "response.completed event should be emitted");
  assert.deepEqual(
    completedPayload.parse(completedEvent.data).response.usage,
    {
      input_tokens: 2249,
      input_tokens_details: { cached_tokens: 0 },
      output_tokens: 123,
      output_tokens_details: { reasoning_tokens: 0 },
      total_tokens: 2372,
    },
    "response.completed must carry usage even when the usage-only chunk trails finish_reason"
  );
});

test("BUG #6906 (flush fallback): live translator still emits response.completed on stream end when no trailing usage chunk ever arrives", () => {
  const events = collectLiveTranslatorEvents([
    {
      id: "chatcmpl-2",
      model: "gpt-4.1",
      choices: [{ index: 0, delta: { content: "Hi" }, finish_reason: null }],
    },
    {
      id: "chatcmpl-2",
      model: "gpt-4.1",
      choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
    },
    null, // stream end (flush)
  ]);

  const completedEvent = events.find((event) => event.event === "response.completed");
  assert.ok(completedEvent, "response.completed event should be emitted on flush");
});

test("BUG #6906: legacy transformer — response.completed carries usage when the usage-only chunk arrives AFTER finish_reason", async () => {
  const chunks = [
    {
      id: "chatcmpl-3",
      model: "gpt-4.1",
      choices: [{ index: 0, delta: { content: "Hello" }, finish_reason: null }],
    },
    {
      id: "chatcmpl-3",
      model: "gpt-4.1",
      choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
      usage: null,
    },
    {
      id: "chatcmpl-3",
      model: "gpt-4.1",
      choices: [],
      usage: { prompt_tokens: 55, completion_tokens: 11, total_tokens: 66 },
    },
  ];

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const readable = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
      }
      controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      controller.close();
    },
  });

  const transformed = readable.pipeThrough(createResponsesApiTransformStream(null, 60000));
  const reader = transformed.getReader();
  let full = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    full += decoder.decode(value, { stream: true });
  }

  // Events are emitted as `event: <type>\ndata: <json>\n\n` blocks.
  const blocks = full.split("\n\n").filter((block) => block.includes("event: response.completed"));
  assert.ok(blocks.length > 0, "response.completed event should be emitted");
  const payload = parseCompletedBlock(blocks[0]);
  assert.deepEqual(
    payload.response.usage,
    {
      input_tokens: 55,
      input_tokens_details: { cached_tokens: 0 },
      output_tokens: 11,
      output_tokens_details: { reasoning_tokens: 0 },
      total_tokens: 66,
    },
    "legacy transformer response.completed must carry usage even when the usage-only chunk trails finish_reason"
  );
});

test("legacy Responses stream keeps Cursor cache writes through the call-log usage extractor", async () => {
  const { extractUsageFromResponse } = await import("../../open-sse/handlers/usageExtractor.ts");
  const frames = [
    {
      id: "chatcmpl-cursor",
      model: "grok-4.7",
      choices: [{ index: 0, delta: { content: "OK" }, finish_reason: null }],
    },
    {
      id: "chatcmpl-cursor",
      model: "grok-4.7",
      choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
    },
    {
      id: "chatcmpl-cursor",
      model: "grok-4.7",
      choices: [],
      usage: {
        prompt_tokens: 5000,
        completion_tokens: 10,
        prompt_tokens_details: { cached_tokens: 1200, cache_creation_tokens: 800 },
        completion_tokens_details: { reasoning_tokens: 3 },
      },
    },
  ];
  const encoder = new TextEncoder();
  const readable = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames)
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`));
      controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      controller.close();
    },
  });
  const transformed = readable.pipeThrough(createResponsesApiTransformStream(null, 60000));
  const full = await new Response(transformed).text();
  const block = full.split("\n\n").find((item) => item.includes("event: response.completed"));
  assert.ok(block);
  const payload = parseCompletedBlock(block);
  const usage = payload.response.usage;
  assert.equal(usage.input_tokens_details.cached_tokens, 1200);
  assert.equal(usage.input_tokens_details.cache_creation_tokens, 800);
  const logged = z
    .object({
      cache_read_input_tokens: z.number().nullish(),
      cached_tokens: z.number().nullish(),
      cache_creation_input_tokens: z.number(),
    })
    .parse(extractUsageFromResponse(payload.response, "cursor"));
  assert.equal(logged.cache_read_input_tokens ?? logged.cached_tokens, 1200);
  assert.equal(logged.cache_creation_input_tokens, 800);
});
