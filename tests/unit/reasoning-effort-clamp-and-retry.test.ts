import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { resetDbInstance } from "../../src/lib/db/core.ts";
import { BaseExecutor, type ExecutorExecuteResult } from "../../open-sse/executors/base.ts";
import {
  getLearnedReasoningEffort,
  recordLearnedReasoningEffort,
  __test_resetLearnedReasoningEffortCaps,
} from "../../open-sse/services/learnedReasoningEffortCaps.ts";

const OVH_422_BODY = JSON.stringify({
  error: {
    message:
      "Failed to deserialize the JSON body into the target type: reasoning_effort: " +
      "unknown variant `xhigh`, expected one of `none`, `high`, `medium`, `low`, `minimal`",
  },
});

// #13452/#13798: an `openai-compatible-*` connection must carry its own baseUrl, or
// buildUrl() refuses to run rather than defaulting to the real OpenAI API. These cases
// exercise reasoning_effort clamping, not URL resolution, so hydrate the connection the
// way a configured one is.
const OVH_CREDENTIALS = {
  providerSpecificData: { baseUrl: "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1" },
};

// Passthrough executor: returns the body unchanged so we assert on exactly what
// base.ts sends upstream.
class SimpleExecutor extends BaseExecutor {
  constructor() {
    super("openai-compatible-chat-eaff6869", {
      baseUrls: ["https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions"],
    });
  }
  async transformRequest(_model: string, body: Record<string, unknown>) {
    return { ...body };
  }
}

function assertSuccessfulRetry(result: ExecutorExecuteResult) {
  assert.ok("response" in result, "Expected an executor result with a response");
  assert.equal(result.response.status, 200);
}

function readEffort(init: RequestInit): string {
  assert.ok(typeof init.body === "string", "Expected a JSON request body");
  const body: unknown = JSON.parse(init.body);
  assert.ok(body && typeof body === "object" && "reasoning_effort" in body);
  assert.ok(typeof body.reasoning_effort === "string");
  return body.reasoning_effort;
}

beforeEach(() => {
  __test_resetLearnedReasoningEffortCaps();
});

after(() => {
  __test_resetLearnedReasoningEffortCaps();
  resetDbInstance();
});

test("422 'unknown variant xhigh, expected one of ...' clamps reasoning_effort and retries once", async () => {
  const executor = new SimpleExecutor();
  const originalFetch = globalThis.fetch;
  const efforts: string[] = [];

  globalThis.fetch = async (_url: string | URL | Request, init: RequestInit = {}) => {
    efforts.push(readEffort(init));
    if (efforts.length === 1) {
      return new Response(OVH_422_BODY, {
        status: 422,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    const result = await executor.execute({
      model: "qwen3-coder-30b-a3b-instruct",
      body: { reasoning_effort: "xhigh" },
      stream: false,
      credentials: OVH_CREDENTIALS,
    });
    assert.equal(efforts.length, 2);
    assert.equal(efforts[0], "xhigh");
    assert.equal(efforts[1], "high");
    const learned = getLearnedReasoningEffort(
      "openai-compatible-chat-eaff6869",
      "qwen3-coder-30b-a3b-instruct"
    );
    assert.ok(learned instanceof Set);
    assert.ok(learned.has("high"));
    assertSuccessfulRetry(result);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("a second request for the same provider+model sends the learned value on the first try", async () => {
  const executor = new SimpleExecutor();
  const originalFetch = globalThis.fetch;
  const efforts: string[] = [];

  globalThis.fetch = async (_url: string | URL | Request, init: RequestInit = {}) => {
    efforts.push(readEffort(init));
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    recordLearnedReasoningEffort(
      "openai-compatible-chat-eaff6869",
      "qwen3-coder-30b-a3b-instruct",
      ["none", "high", "medium", "low", "minimal"]
    );
    await executor.execute({
      model: "qwen3-coder-30b-a3b-instruct",
      body: { reasoning_effort: "xhigh" },
      stream: false,
      credentials: OVH_CREDENTIALS,
    });
    assert.equal(efforts.length, 1);
    assert.equal(efforts[0], "high");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("400 please use low, high, or max clamps and retries once (nearest-tier: medium -> high, #11295)", async () => {
  const executor = new SimpleExecutor();
  const originalFetch = globalThis.fetch;
  const efforts: string[] = [];
  const BODY_400_PLEASE_USE = JSON.stringify({
    error: {
      message:
        "This model always engages in thinking and cannot be disabled; please use low, high, or max",
    },
  });

  globalThis.fetch = async (_url: string | URL | Request, init: RequestInit = {}) => {
    efforts.push(readEffort(init));
    if (efforts.length === 1) {
      return new Response(BODY_400_PLEASE_USE, {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    const result = await executor.execute({
      model: "x-preview-f-free",
      body: { reasoning_effort: "medium" },
      stream: false,
      credentials: OVH_CREDENTIALS,
    });
    assert.equal(efforts.length, 2);
    assert.equal(efforts[0], "medium");
    // #11295: nearest-tier — smallest accepted >= demand — maps medium(3) to
    // high(4), the smallest accepted rank at or above it (was "low" under the
    // old downgrade-only direction).
    assert.equal(efforts[1], "high");
    const learned = getLearnedReasoningEffort(
      "openai-compatible-chat-eaff6869",
      "x-preview-f-free"
    );
    assert.ok(learned instanceof Set);
    assert.ok(learned.has("low"));
    assert.ok(learned.has("high"));
    assertSuccessfulRetry(result);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("400 please use low, medium with ultra retries to medium", async () => {
  const executor = new SimpleExecutor();
  const originalFetch = globalThis.fetch;
  const efforts: string[] = [];
  const BODY_400_ULTRA = JSON.stringify({
    error: { message: "please use low, medium" },
  });

  globalThis.fetch = async (_url: string | URL | Request, init: RequestInit = {}) => {
    efforts.push(readEffort(init));
    if (efforts.length === 1) {
      return new Response(BODY_400_ULTRA, {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    const result = await executor.execute({
      model: "x-preview-f-free-2",
      body: { reasoning_effort: "ultra" },
      stream: false,
      credentials: OVH_CREDENTIALS,
    });
    assert.equal(efforts.length, 2);
    assert.equal(efforts[0], "ultra");
    assert.equal(efforts[1], "medium");
    assertSuccessfulRetry(result);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("sub-floor clamp now retries: learned {high,max} with low request clamps up to high (#11295)", async () => {
  const executor = new SimpleExecutor();
  const originalFetch = globalThis.fetch;
  const efforts: string[] = [];
  const BODY_400_HIGH_MAX = JSON.stringify({
    error: { message: "please use high, or max" },
  });

  globalThis.fetch = async (_url: string | URL | Request, init: RequestInit = {}) => {
    efforts.push(readEffort(init));
    if (efforts.length === 1) {
      return new Response(BODY_400_HIGH_MAX, {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    // #11295: low is below the learned minimum {high,max}. Pre-#11295 this was
    // a downgrade-only passthrough (no clamp, no retry, upstream stayed 400
    // forever). Nearest-tier now clamps up to the accepted floor (high) and
    // retries once, succeeding.
    const result = await executor.execute({
      model: "x-preview-f-free-3",
      body: { reasoning_effort: "low" },
      stream: false,
      credentials: OVH_CREDENTIALS,
    });
    assert.equal(efforts.length, 2);
    assert.equal(efforts[0], "low");
    assert.equal(efforts[1], "high");
    assertSuccessfulRetry(result);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
