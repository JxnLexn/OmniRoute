import test from "node:test";
import assert from "node:assert/strict";

// OpenCode `subagent.sessionID` is an optional plain string. Absence means "spawn a
// new child". Responses/Codex strict mode forces every declared property into
// `required`, so models invent fillers (`ses_`, `ses_new`, parent IDs) unless
// OmniRoute offers `null` as the omission sentinel and strips it before the client
// sees the tool call. This is the string counterpart of the #7023 enum sentinel.

const { injectOptionalStringOmissionSentinel, injectOptionalStringOmissionForTools } =
  await import("../../open-sse/translator/helpers/schemaCoercion.ts");
const { stripEmptyOptionalToolArgs } =
  await import("../../open-sse/translator/response/openai-responses/pureHelpers.ts");
const { openaiResponsesToOpenAIResponse } =
  await import("../../open-sse/translator/response/openai-responses.ts");
const { translateRequest } = await import("../../open-sse/translator/index.ts");
const { FORMATS } = await import("../../open-sse/translator/formats.ts");
const { translateNonStreamingResponse } =
  await import("../../open-sse/handlers/responseTranslator.ts");
const { extractToolSchemaMap } =
  await import("../../open-sse/translator/response/openai-responses/toolSchemas.ts");

const OMISSION_MARKER = "null = omit this parameter";

const OPENCODE_SUBAGENT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    agent: { type: "string" },
    description: { type: "string" },
    prompt: { type: "string" },
    sessionID: {
      type: "string",
      description: "Continue a specific previous subagent conversation",
    },
    background: { type: "boolean" },
  },
  required: ["agent", "description", "prompt"],
};

const SUBAGENT_TOOL_CHAT = {
  type: "function",
  function: {
    name: "subagent",
    parameters: structuredClone(OPENCODE_SUBAGENT_SCHEMA),
  },
};

const SUBAGENT_TOOL_RESPONSES = {
  type: "function",
  name: "subagent",
  parameters: structuredClone(OPENCODE_SUBAGENT_SCHEMA),
};

const NATIVE_CUSTOM_TOOL = {
  type: "custom",
  name: "apply_patch",
  format: { type: "grammar", syntax: "lark", definition: "start: /.+/ " },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown) {
  assert.ok(isRecord(value), "expected an object");
  return value;
}

function isList(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

function asList(value: unknown) {
  assert.ok(isList(value), "expected an array");
  return value;
}

function findTool(tools: unknown, name: string) {
  const match = asList(tools).find(
    (t) => isRecord(t) && (t.name === name || (isRecord(t.function) && t.function.name === name))
  );
  return asRecord(match);
}

function toolParameters(value: unknown) {
  const tool = asRecord(value);
  const fn = isRecord(tool.function) ? tool.function : undefined;
  return asRecord(tool.parameters ?? fn?.parameters ?? tool.input_schema);
}

function property(schema: unknown, name: string) {
  const properties = asRecord(asRecord(schema).properties);
  return asRecord(properties[name]);
}

function sessionIdSchema(params: unknown) {
  return property(params, "sessionID");
}

function assertOmissionSentinel(prop: Record<string, unknown>) {
  assert.ok(typeof prop.description === "string");
  assert.deepEqual(prop.type, ["string", "null"]);
  assert.match(
    prop.description,
    new RegExp(OMISSION_MARKER.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  );
  assert.equal(Array.isArray(prop.enum), false);
}

function parseArgs(raw: unknown) {
  assert.ok(typeof raw === "string");
  return asRecord(JSON.parse(raw));
}

function toolArguments(message: unknown) {
  if (!isRecord(message) || !isList(message.tool_calls)) return undefined;
  const call: unknown = message.tool_calls[0];
  return isRecord(call) && isRecord(call.function) ? call.function.arguments : undefined;
}

function responseArgs(response: unknown, field: "message" | "delta") {
  const choice = asList(asRecord(response).choices)[0];
  return parseArgs(toolArguments(asRecord(choice)[field]));
}

function collectArgs(chunks: unknown) {
  const list: readonly unknown[] = isList(chunks) ? chunks : chunks ? [chunks] : [];
  let raw = "";
  let finishReason: string | null = null;
  for (const chunk of list) {
    if (!isRecord(chunk) || !chunk.choices) continue;
    const choice = asList(chunk.choices)[0];
    if (!isRecord(choice)) continue;
    const args = toolArguments(choice.delta);
    if (typeof args === "string") raw += args;
    if (choice.finish_reason) {
      assert.ok(typeof choice.finish_reason === "string");
      finishReason = choice.finish_reason;
    }
  }
  return { raw, finishReason, parsed: raw ? parseArgs(raw) : null };
}

test("RED: translateRequest OpenAI→Responses widens optional default-less sessionID", () => {
  const body = {
    model: "gpt-5.1-codex",
    messages: [{ role: "user", content: "hi" }],
    tools: [structuredClone(SUBAGENT_TOOL_CHAT)],
  };

  const toResponses = asRecord(
    translateRequest(
      FORMATS.OPENAI,
      FORMATS.OPENAI_RESPONSES,
      "gpt-5.1-codex",
      structuredClone(body)
    )
  );
  const tool = findTool(toResponses.tools, "subagent");
  const params = toolParameters(tool);
  assertOmissionSentinel(sessionIdSchema(params));
  assert.equal(property(params, "agent").type, "string");
  assert.equal(property(params, "background").type, "boolean");
  assert.deepEqual(params.required, ["agent", "description", "prompt"]);
});

test("RED: same-format Responses applies string omission without flattening native tools", () => {
  const body = {
    model: "gpt-5.1-codex",
    input: [{ role: "user", content: "hi" }],
    tools: [structuredClone(SUBAGENT_TOOL_RESPONSES), structuredClone(NATIVE_CUSTOM_TOOL)],
  };

  const sameFormat = asRecord(
    translateRequest(
      FORMATS.OPENAI_RESPONSES,
      FORMATS.OPENAI_RESPONSES,
      "gpt-5.1-codex",
      structuredClone(body)
    )
  );
  const functionTool = findTool(sameFormat.tools, "subagent");
  assertOmissionSentinel(sessionIdSchema(toolParameters(functionTool)));

  const custom = asRecord(
    asList(sameFormat.tools).find((t) => isRecord(t) && t.name === "apply_patch")
  );
  assert.equal(custom.type, "custom");
  assert.deepEqual(custom.format, NATIVE_CUSTOM_TOOL.format);
  assert.equal(custom.parameters, undefined);
});

test("characterization: non-Responses target leaves sessionID unchanged", () => {
  const body = {
    model: "claude-3-7-sonnet",
    messages: [{ role: "user", content: "hi" }],
    tools: [structuredClone(SUBAGENT_TOOL_CHAT)],
  };
  const toClaude = asRecord(
    translateRequest(FORMATS.OPENAI, FORMATS.CLAUDE, "claude-3-7-sonnet", structuredClone(body))
  );
  const tool = asList(toClaude.tools).find(
    (t) => isRecord(t) && String(t.name).includes("subagent")
  );
  const schema = toolParameters(tool);
  assert.equal(sessionIdSchema(schema).type, "string");
  assert.equal(String(sessionIdSchema(schema).description || "").includes(OMISSION_MARKER), false);
});

test("characterization: required string stays non-nullable; unmarked required null is kept", () => {
  const requiredOnly = injectOptionalStringOmissionSentinel({
    type: "object",
    properties: { sessionID: { type: "string" } },
    required: ["sessionID"],
  });
  assert.equal(sessionIdSchema(requiredOnly).type, "string");

  const requiredNull = stripEmptyOptionalToolArgs(
    { sessionID: null, agent: "explore" },
    "subagent",
    {
      type: "object",
      properties: { sessionID: { type: "string" }, agent: { type: "string" } },
      required: ["sessionID", "agent"],
    }
  );
  assert.equal(Object.hasOwn(asRecord(requiredNull), "sessionID"), true);
  assert.equal(asRecord(requiredNull).sessionID, null);
});

test("characterization: optional string with default stays unsentinelled through translateRequest", () => {
  const body = {
    model: "gpt-5.1-codex",
    messages: [{ role: "user", content: "hi" }],
    tools: [
      {
        type: "function",
        function: {
          name: "subagent",
          parameters: {
            type: "object",
            properties: {
              agent: { type: "string" },
              sessionID: { type: "string", default: "" },
            },
            required: ["agent"],
          },
        },
      },
    ],
  };
  const toResponses = asRecord(
    translateRequest(
      FORMATS.OPENAI,
      FORMATS.OPENAI_RESPONSES,
      "gpt-5.1-codex",
      structuredClone(body)
    )
  );
  const params = toolParameters(findTool(toResponses.tools, "subagent"));
  assert.equal(sessionIdSchema(params).type, "string");
  assert.equal(String(sessionIdSchema(params).description || "").includes(OMISSION_MARKER), false);
});

test("characterization: optional unmarked null is already stripped; real IDs are kept", () => {
  const optionalSchema = structuredClone(OPENCODE_SUBAGENT_SCHEMA);
  const stripped = stripEmptyOptionalToolArgs(
    {
      agent: "explore",
      description: "spawn",
      prompt: "do work",
      sessionID: null,
    },
    "subagent",
    optionalSchema
  );
  assert.equal(Object.hasOwn(asRecord(stripped), "sessionID"), false);

  const kept = stripEmptyOptionalToolArgs(
    {
      agent: "explore",
      description: "continue",
      prompt: "do work",
      sessionID: "ses_valid_child",
    },
    "subagent",
    optionalSchema
  );
  assert.equal(asRecord(kept).sessionID, "ses_valid_child");
});

test("RED: strictified required sessionID with OmniRoute marker still drops null", () => {
  const strictified = {
    type: "object",
    additionalProperties: false,
    properties: {
      agent: { type: "string" },
      description: { type: "string" },
      prompt: { type: "string" },
      sessionID: {
        type: ["string", "null"],
        description: `Continue a specific previous subagent conversation (${OMISSION_MARKER})`,
      },
      background: { type: "boolean" },
    },
    required: ["agent", "description", "prompt", "sessionID", "background"],
  };
  const stripped = stripEmptyOptionalToolArgs(
    {
      agent: "explore",
      description: "spawn",
      prompt: "do work",
      sessionID: null,
    },
    "subagent",
    strictified
  );
  assert.equal(Object.hasOwn(asRecord(stripped), "sessionID"), false);
  assert.equal(asRecord(stripped).agent, "explore");
});

test("characterization: empty sessionID is stripped; nested optional strings are not widened", () => {
  const emptyStripped = stripEmptyOptionalToolArgs(
    {
      agent: "explore",
      description: "spawn",
      prompt: "do work",
      sessionID: "",
    },
    "subagent",
    OPENCODE_SUBAGENT_SCHEMA
  );
  assert.equal(Object.hasOwn(asRecord(emptyStripped), "sessionID"), false);

  const nested = injectOptionalStringOmissionSentinel({
    type: "object",
    properties: {
      items: {
        type: "array",
        items: {
          type: "object",
          properties: { sessionID: { type: "string" } },
          required: [],
        },
      },
      wrapper: {
        anyOf: [{ type: "object", properties: { sessionID: { type: "string" } } }],
      },
      $defs: {
        child: { type: "object", properties: { sessionID: { type: "string" } } },
      },
    },
    required: [],
  });
  assert.equal(sessionIdSchema(property(nested, "items").items).type, "string");
  assert.equal(sessionIdSchema(asList(property(nested, "wrapper").anyOf)[0]).type, "string");
  assert.equal(sessionIdSchema(property(nested, "$defs").child).type, "string");

  const mixedUnion = injectOptionalStringOmissionSentinel({
    type: "object",
    properties: { value: { type: ["string", "number"] } },
    required: [],
  });
  assert.deepEqual(property(mixedUnion, "value").type, ["string", "number"]);
});

test("characterization: string omission injection is idempotent", () => {
  const once = injectOptionalStringOmissionSentinel(structuredClone(OPENCODE_SUBAGENT_SCHEMA));
  const twice = injectOptionalStringOmissionSentinel(once);
  const session = sessionIdSchema(twice);
  assertOmissionSentinel(session);
  assert.ok(typeof session.description === "string");
  assert.equal(session.description.split(OMISSION_MARKER).length - 1, 1);
  const toolsOnce = injectOptionalStringOmissionForTools([
    structuredClone(SUBAGENT_TOOL_RESPONSES),
  ]);
  const toolsTwice = injectOptionalStringOmissionForTools(toolsOnce);
  assertOmissionSentinel(sessionIdSchema(toolParameters(asList(toolsTwice)[0])));
});

test("characterization: fragmented deltas + output_item.done emit cleaned lowercase subagent args", () => {
  const schema = {
    type: "object",
    properties: {
      agent: { type: "string" },
      description: { type: "string" },
      prompt: { type: "string" },
      sessionID: {
        type: ["string", "null"],
        description: `Continue a specific previous subagent conversation (${OMISSION_MARKER})`,
      },
    },
    required: ["agent", "description", "prompt"],
  };
  const state = { toolSchemas: new Map([["subagent", schema]]) };
  openaiResponsesToOpenAIResponse(
    {
      type: "response.output_item.added",
      item: { type: "function_call", call_id: "call_1", name: "subagent" },
    },
    state
  );
  const raw = JSON.stringify({
    agent: "explore",
    description: "spawn",
    prompt: "do work",
    sessionID: null,
  });
  assert.equal(
    openaiResponsesToOpenAIResponse(
      { type: "response.function_call_arguments.delta", delta: raw.slice(0, 40) },
      state
    ),
    null
  );
  assert.equal(
    openaiResponsesToOpenAIResponse(
      { type: "response.function_call_arguments.delta", delta: raw.slice(40) },
      state
    ),
    null
  );
  const args = responseArgs(
    openaiResponsesToOpenAIResponse(
      {
        type: "response.output_item.done",
        item: { type: "function_call", call_id: "call_1", name: "subagent", arguments: raw },
      },
      state
    ),
    "delta"
  );
  assert.equal(Object.hasOwn(args, "sessionID"), false);
  assert.equal(args.agent, "explore");
  assert.equal(args.prompt, "do work");
});

test("RED: incomplete-stream flush emits cleaned lowercase subagent arguments", () => {
  const schema = {
    type: "object",
    properties: {
      agent: { type: "string" },
      description: { type: "string" },
      prompt: { type: "string" },
      sessionID: {
        type: ["string", "null"],
        description: `Continue a specific previous subagent conversation (${OMISSION_MARKER})`,
      },
    },
    required: ["agent", "description", "prompt"],
  };
  const state = { toolSchemas: new Map([["subagent", schema]]) };
  openaiResponsesToOpenAIResponse(
    {
      type: "response.output_item.added",
      item: { type: "function_call", call_id: "call_1", name: "subagent" },
    },
    state
  );
  const raw = JSON.stringify({
    agent: "explore",
    description: "spawn",
    prompt: "do work",
    sessionID: null,
  });
  openaiResponsesToOpenAIResponse(
    { type: "response.function_call_arguments.delta", delta: raw },
    state
  );
  const { parsed, finishReason } = collectArgs(openaiResponsesToOpenAIResponse(null, state));
  assert.ok(parsed);
  assert.equal(Object.hasOwn(parsed, "sessionID"), false);
  assert.equal(parsed.agent, "explore");
  assert.equal(finishReason, "tool_calls");
});

test("RED: non-streaming Responses translation drops sessionID null when given the schema", () => {
  const schema = {
    type: "object",
    properties: {
      agent: { type: "string" },
      description: { type: "string" },
      prompt: { type: "string" },
      sessionID: {
        type: ["string", "null"],
        description: `Continue a specific previous subagent conversation (${OMISSION_MARKER})`,
      },
    },
    required: ["agent", "description", "prompt", "sessionID"],
  };
  const responseBody = {
    id: "resp_1",
    object: "response",
    output: [
      {
        type: "function_call",
        call_id: "call_1",
        name: "subagent",
        arguments: JSON.stringify({
          agent: "explore",
          description: "spawn",
          prompt: "do work",
          sessionID: null,
        }),
      },
    ],
  };
  const translated = translateNonStreamingResponse(
    responseBody,
    FORMATS.OPENAI_RESPONSES,
    FORMATS.OPENAI,
    null,
    new Map([["subagent", schema]])
  );
  const args = responseArgs(translated, "message");
  assert.equal(Object.hasOwn(args, "sessionID"), false);
  assert.equal(args.agent, "explore");
});

test("characterization: non-streaming keeps a real sessionID and legacy empty cleanup without schema", () => {
  const withId = translateNonStreamingResponse(
    {
      id: "resp_2",
      object: "response",
      output: [
        {
          type: "function_call",
          call_id: "call_2",
          name: "subagent",
          arguments: JSON.stringify({
            agent: "explore",
            description: "continue",
            prompt: "do work",
            sessionID: "ses_valid_child",
          }),
        },
      ],
    },
    FORMATS.OPENAI_RESPONSES,
    FORMATS.OPENAI
  );
  const kept = responseArgs(withId, "message");
  assert.equal(kept.sessionID, "ses_valid_child");

  const noSchema = translateNonStreamingResponse(
    {
      id: "resp_3",
      object: "response",
      output: [
        {
          type: "function_call",
          call_id: "call_3",
          name: "other",
          arguments: { note: "", tags: [] },
        },
      ],
    },
    FORMATS.OPENAI_RESPONSES,
    FORMATS.OPENAI
  );
  const cleaned = responseArgs(noSchema, "message");
  assert.equal(Object.hasOwn(cleaned, "note"), false);
  assert.equal(Object.hasOwn(cleaned, "tags"), false);
});

test("characterization: extractToolSchemaMap still keys OpenCode subagent by lowercase name", () => {
  const map = extractToolSchemaMap({ tools: [structuredClone(SUBAGENT_TOOL_RESPONSES)] });
  assert.ok(map);
  assert.ok(map.has("subagent"));
  assert.equal(sessionIdSchema(map.get("subagent")).type, "string");
});
