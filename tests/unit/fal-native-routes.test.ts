import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "fal-native-routes-"));
process.env.API_KEY_SECRET = "fal-native-test-secret";
process.env.INITIAL_PASSWORD = "fal-native-tests-only-password";
process.env.FAL_NATIVE_ENABLED = "true";
const run = await import("../../src/app/api/v1/fal/run/route.ts");
const jobs = await import("../../src/app/api/v1/fal/jobs/[id]/route.ts");
const models = await import("../../src/app/api/v1/fal/models/route.ts");
const registration = await import("../../src/app/api/providers/[id]/fal/route.ts");
const edits = await import("../../src/app/api/v1/images/edits/route.ts");
const generations = await import("../../src/app/api/v1/images/generations/route.ts");
const db = await import("../../src/lib/db/fal.ts");
const providers = await import("../../src/lib/db/providers.ts");
const keys = await import("../../src/lib/db/apiKeys.ts");
const core = await import("../../src/lib/db/core.ts");
const costs = await import("../../src/domain/costRules.ts");
const { waitForCallLogSaves } = await import("../../src/lib/usage/callLogs.ts");
function checkedRoute<Args extends unknown[]>(handler: (...args: Args) => unknown) {
  return async (...args: Args) => {
    const response: unknown = await handler(...args);
    assert.ok(response instanceof Response);
    return response;
  };
}

const submitJob = checkedRoute(run.POST);
const getJob = checkedRoute(jobs.GET);
const cancelJob = checkedRoute(jobs.DELETE);
const sendJobInput = checkedRoute(jobs.POST);
const listModels = checkedRoute(models.GET);
const registerModel = checkedRoute(registration.PUT);
const generateImage = checkedRoute(generations.POST);

function assertRecord(value: unknown): asserts value is Record<string, unknown> {
  assert.ok(value !== null && typeof value === "object" && !Array.isArray(value));
}

function parseObject(text: string) {
  const value: unknown = JSON.parse(text);
  assertRecord(value);
  return value;
}

async function readObject(response: Response) {
  const value: unknown = await response.json();
  assertRecord(value);
  return value;
}

async function readReceipt(response: Response) {
  const receipt = await readObject(response);
  assert.ok(typeof receipt.id === "string");
  return { ...receipt, id: receipt.id, status: receipt.status };
}

function expectArray(value: unknown): unknown[] {
  assert.ok(Array.isArray(value));
  return value;
}

async function assertImageUrl(response: Response) {
  const payload = await readObject(response);
  const image = expectArray(payload.data)[0];
  assertRecord(image);
  assert.equal(image.url, "data:image/png;base64,CAkK");
  assert.equal(image.b64_json, undefined);
}

const endpoint = "fal-ai/hunyuan3d-v21";
const definition = parseObject(
  readFileSync(new URL("../fixtures/fal/fal-ai_hunyuan3d-v21.json", import.meta.url), "utf8")
);
const originalFetch = globalThis.fetch;
const connection = await providers.createProviderConnection({
  provider: "fal-ai",
  authType: "apikey",
  apiKey: "fal-account-one-test-secret",
  isActive: true,
  testStatus: "active",
  name: "fal-test-account",
});
const otherConnection = await providers.createProviderConnection({
  provider: "fal-ai",
  authType: "apikey",
  apiKey: "fal-account-two-test-secret",
  isActive: true,
  testStatus: "active",
  name: "fal-other-account",
});
assert.ok(connection);
assert.ok(otherConnection);
const key = await keys.createApiKey("fal test key", "fal-test-machine", ["manage"], {
  allowedConnections: [String(connection.id)],
});
const otherKey = await keys.createApiKey("fal other key", "fal-test-machine-two", [], {
  allowedConnections: [String(otherConnection.id)],
});
const nativeOutput = {
  mesh: {
    url: "https://example.com/model.glb",
    content_type: "model/gltf-binary",
    file_name: "model.glb",
  },
  textures: [{ url: "https://example.com/texture.png", width: 1024 }],
  preview_url: "https://example.com/preview.png",
};
const sent: Array<{ url: string; method: string; body?: Record<string, unknown> }> = [];
function postedBody(url: string) {
  const posted = sent.find((call) => call.url === url)?.body;
  assert.ok(posted, `Expected a request body for ${url}`);
  return posted;
}

let cancelStatus = "OK";
test.beforeEach(() => {
  sent.length = 0;
  globalThis.fetch = async (url: unknown, init: RequestInit = {}) => {
    const target = String(url);
    sent.push({
      url: target,
      method: init.method ?? "GET",
      ...(init.body ? { body: parseObject(String(init.body)) } : {}),
    });
    assert.equal(new Headers(init.headers).get("authorization"), "Key fal-account-one-test-secret");
    if (
      target.startsWith("https://api.fal.ai/") &&
      new URL(target).searchParams.get("endpoint_id")?.startsWith("openai/")
    ) {
      const selected = new URL(target).searchParams.get("endpoint_id");
      assert.ok(selected);
      const imageDefinition = parseObject(
        readFileSync(
          new URL(`../fixtures/fal/${selected.replaceAll("/", "_")}.json`, import.meta.url),
          "utf8"
        )
      );
      return Response.json({ models: [imageDefinition], has_more: false, next_cursor: null });
    }
    if (target.startsWith("https://fal.run/openai/gpt-image-")) {
      return Response.json({ images: [{ url: "data:image/png;base64,CAkK" }] });
    }
    if (target.startsWith("https://api.fal.ai/"))
      return Response.json({ models: [definition], has_more: false, next_cursor: null });
    if (target === `https://queue.fal.run/${endpoint}`)
      return Response.json({
        request_id: "upstream-id",
        status_url: "https://queue.fal.run/fal-ai/hunyuan3d-v21/requests/upstream-id/status",
        response_url: "https://queue.fal.run/fal-ai/hunyuan3d-v21/requests/upstream-id",
        cancel_url: "https://queue.fal.run/fal-ai/hunyuan3d-v21/requests/upstream-id/cancel",
      });
    if (target.endsWith("/status")) return Response.json({ status: "COMPLETED" });
    if (target.endsWith("/cancel"))
      return Response.json({ status: cancelStatus }, { status: cancelStatus === "OK" ? 200 : 202 });
    return Response.json(nativeOutput);
  };
});
test.after(async () => {
  globalThis.fetch = originalFetch;
  await waitForCallLogSaves(10_000);
  keys.resetApiKeyState();
  core.resetDbInstance();
});

function request(
  path: string,
  method = "GET",
  body?: unknown,
  apiKey = key.key,
  headers: Record<string, string> = {}
) {
  return new Request(`http://localhost/api/v1/fal/${path}`, {
    method,
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
const body = {
  endpoint_id: endpoint,
  input: { input_image_url: "https://example.com/source.png" },
  transport: "queue",
};

test("native queue reserves once; retries and repeated result GETs never regenerate or rebill", async () => {
  const response = await submitJob(
    request("run", "POST", body, key.key, { "Idempotency-Key": "same-native-input" })
  );
  assert.equal(response.status, 202, await response.clone().text());
  const receipt = await readReceipt(response);
  const repeat = await submitJob(
    request("run", "POST", body, key.key, { "Idempotency-Key": "same-native-input" })
  );
  assert.equal((await readObject(repeat)).id, receipt.id);
  for (let i = 0; i < 2; i++) {
    const result = await getJob(request(`jobs/${receipt.id}?result=true`), {
      params: Promise.resolve({ id: receipt.id }),
    });
    assert.equal(result.status, 200, await result.clone().text());
    const payload = await readObject(result);
    assert.deepEqual(payload.output, nativeOutput);
    assert.equal(expectArray(payload.artifacts).length, 3);
    assert.equal(JSON.stringify(payload).includes("test-secret"), false);
  }
  assert.equal(sent.filter((call) => call.method === "POST").length, 1);
  assert.equal(db.loadFalJob(receipt.id)?.accounted, true);
  const conflict = await submitJob(
    request("run", "POST", { ...body, input: { ...body.input, seed: 42 } }, key.key, {
      "Idempotency-Key": "same-native-input",
    })
  );
  assert.equal(conflict.status, 400);
});

test("idempotency ignores object key ordering and preserves ordered references and nulls", () => {
  const input = {
    options: { enabled: false, count: 0 },
    refs: ["second", "first"],
    nullable: null,
  };
  const reserved = db.reserveFalJob(
    "fingerprint-owner",
    String(connection.id),
    endpoint,
    input,
    "ordered-input"
  );
  const recovered = db.findFalReservation("fingerprint-owner", "ordered-input", endpoint, {
    nullable: null,
    refs: ["second", "first"],
    options: { count: 0, enabled: false },
  });
  assert.equal(recovered?.id, reserved.job.id);
  assert.throws(
    () =>
      db.findFalReservation("fingerprint-owner", "ordered-input", endpoint, {
        ...input,
        refs: ["first", "second"],
      }),
    /different fal input/
  );
  assert.equal(db.findFalReservation("another-owner", "ordered-input", endpoint, input), null);
});

test("job ownership, model restrictions and connection scopes survive retrieval and cancellation", async () => {
  const response = await submitJob(request("run", "POST", body));
  const receipt = await readReceipt(response);
  assert.equal(response.status, 202, JSON.stringify(receipt));
  const outsider = await getJob(request(`jobs/${receipt.id}`, "GET", undefined, otherKey.key), {
    params: Promise.resolve({ id: receipt.id }),
  });
  assert.equal(outsider.status, 403);
  const denied = await submitJob(
    request("run", "POST", { ...body, connection_id: otherConnection.id })
  );
  assert.equal(denied.status, 403);
  cancelStatus = "CANCELLATION_REQUESTED";
  const cancellation = await cancelJob(request(`jobs/${receipt.id}`, "DELETE"), {
    params: Promise.resolve({ id: receipt.id }),
  });
  assert.equal(cancellation.status, 202);
  assert.equal((await readObject(cancellation)).status, "CANCELLATION_REQUESTED");
});

test("completed jobs remain retrievable when their unknown cost exhausts a limited budget", async () => {
  costs.setBudget(key.id, { dailyLimitUsd: 1, resetInterval: "daily" });
  try {
    const submitted = await submitJob(
      request("run", "POST", body, key.key, { "Idempotency-Key": "budget-recovery" })
    );
    assert.equal(submitted.status, 202, await submitted.clone().text());
    const receipt = await readReceipt(submitted);
    assert.equal(costs.checkBudget(key.id).allowed, false);
    const recovered = await submitJob(
      request("run", "POST", body, key.key, { "Idempotency-Key": "budget-recovery" })
    );
    assert.equal(recovered.status, 202, await recovered.clone().text());
    assert.equal((await readObject(recovered)).id, receipt.id);
    const result = await getJob(request(`jobs/${receipt.id}?result=true`), {
      params: Promise.resolve({ id: receipt.id }),
    });
    assert.equal(result.status, 200, await result.clone().text());
    const next = await submitJob(
      request("run", "POST", body, key.key, { "Idempotency-Key": "new-after-budget" })
    );
    assert.equal(next.status, 429);
  } finally {
    costs.resetCostData();
  }
});

test("uncertain submissions retain a recoverable receipt after the budget fails closed", async () => {
  const fetcher = globalThis.fetch;
  let submissions = 0;
  globalThis.fetch = async (url: RequestInfo | URL, init?: RequestInit) => {
    if (String(url) === `https://queue.fal.run/${endpoint}` && init?.method === "POST") {
      submissions++;
      throw new TypeError("connection reset after dispatch");
    }
    return fetcher(url, init);
  };
  costs.setBudget(key.id, { dailyLimitUsd: 1, resetInterval: "daily" });
  try {
    const first = await submitJob(
      request("run", "POST", body, key.key, { "Idempotency-Key": "uncertain-recovery" })
    );
    assert.equal(first.status, 502);
    const id = first.headers.get("X-Request-ID");
    assert.ok(id);
    assert.equal(costs.checkBudget(key.id).allowed, false);
    const recovered = await submitJob(
      request("run", "POST", body, key.key, { "Idempotency-Key": "uncertain-recovery" })
    );
    assert.equal(recovered.status, 202);
    const receipt = await readReceipt(recovered);
    assert.equal(receipt.id, id);
    assert.equal(receipt.status, "SUBMISSION_UNKNOWN");
    assert.equal(submissions, 1);
  } finally {
    globalThis.fetch = fetcher;
    costs.resetCostData();
  }
});

test("discovery retains cursors and malformed/missing schemas cannot execute", async () => {
  const response = await listModels(request("models?q=mesh&category=image-to-3d&cursor=page-two"));
  assert.equal(response.status, 200);
  const url = new URL(sent[0].url);
  assert.equal(url.searchParams.get("cursor"), "page-two");
  assert.equal(url.searchParams.get("category"), "image-to-3d");
  const missing = await submitJob(
    request("run", "POST", { endpoint_id: "missing/endpoint", input: {}, transport: "direct" })
  );
  assert.equal(missing.status, 404);
  assert.equal(
    sent.some((call) => call.method === "POST"),
    false
  );
});

test("management registration validates a manual schema and gives it a real native path", async () => {
  const manual = { ...definition, endpoint_id: "new-publisher/private-app" };
  const registered = await registerModel(
    new Request(`http://localhost/api/providers/${connection.id}/fal`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${key.key}`, "Content-Type": "application/json" },
      body: JSON.stringify(manual),
    }),
    { params: Promise.resolve({ id: String(connection.id) }) }
  );
  assert.equal(registered.status, 200, await registered.clone().text());
  const result = await submitJob(
    request("run", "POST", {
      ...body,
      endpoint_id: manual.endpoint_id,
      connection_id: connection.id,
      transport: "direct",
    })
  );
  assert.equal(result.status, 200, await result.clone().text());
  assert.equal(
    sent.some((call) => call.url === "https://fal.run/new-publisher/private-app"),
    true
  );
});

test("manual registration rejects invalid envelopes before discovery or dispatch", async () => {
  for (const value of [null, [], {}, { endpoint_id: endpoint, openapi: [] }]) {
    const response = await registerModel(
      new Request(`http://localhost/api/providers/${connection.id}/fal`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${key.key}`, "Content-Type": "application/json" },
        body: JSON.stringify(value),
      }),
      { params: Promise.resolve({ id: String(connection.id) }) }
    );
    assert.equal(response.status, 400, await response.clone().text());
  }
  assert.equal(sent.length, 0);
});

test("socket input rejects invalid envelopes without spending another inference", async () => {
  const id = "invalid-socket-envelope";
  db.saveFalJob({
    id,
    owner: key.id,
    connectionId: String(connection.id),
    endpoint: "fal-ai/fast-lcm-diffusion",
    transport: "realtime",
    status: "REALTIME",
    createdAt: Date.now(),
    accounted: true,
  });
  for (const value of [null, [], {}, { input: [] }, { input: {}, extra: true }]) {
    const response = await sendJobInput(request(`jobs/${id}`, "POST", value), {
      params: Promise.resolve({ id }),
    });
    assert.equal(response.status, 400, await response.clone().text());
  }
  assert.equal(sent.length, 0);
  assert.equal(db.loadFalJob(id)?.status, "REALTIME");
});

test("image edit JSON preserves quality, custom dimensions, masks, count and schema-specific reference limit", async () => {
  const response = await edits.POST(
    new Request("http://localhost/api/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${key.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "fal-ai/openai/gpt-image-2.5/sunburst/edit",
        prompt: "a blue cube",
        quality: "max",
        size: "1536x1024",
        mask: "data:image/png;base64,BAUG",
        n: 2,
        enable_safety_checker: false,
        images: Array.from({ length: 12 }, () => "data:image/png;base64,AQID"),
      }),
    })
  );
  assert.equal(response.status, 200, await response.clone().text());
  const posted = postedBody("https://fal.run/openai/gpt-image-2.5/sunburst/edit");
  assert.equal(posted.quality, "max");
  assert.equal(posted.num_images, 2);
  assert.equal(posted.enable_safety_checker, false);
  assert.equal(posted.mask_url, "data:image/png;base64,BAUG");
  assert.deepEqual(posted.image_size, { width: 1536, height: 1024 });
  assert.equal(expectArray(posted.image_urls).length, 12);
});

test("image edit multipart preserves additional fields and ordered references", async () => {
  const form = new FormData();
  form.set("model", "fal-ai/openai/gpt-image-2.5/flare/edit");
  form.set("prompt", "a blue cube");
  form.set("quality", "max");
  form.set("n", "2");
  form.append("image[]", new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }), "first.png");
  form.append(
    "image[]",
    new Blob([new Uint8Array([4, 5, 6])], { type: "image/png" }),
    "second.png"
  );
  form.set("mask", new Blob([new Uint8Array([7, 8, 9])], { type: "image/png" }), "mask.png");
  const response = await edits.POST(
    new Request("http://localhost/api/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${key.key}` },
      body: form,
    })
  );
  assert.equal(response.status, 200, await response.clone().text());
  const posted = postedBody("https://fal.run/openai/gpt-image-2.5/flare/edit");
  assert.equal(posted.quality, "max");
  assert.equal(posted.num_images, 2);
  assert.deepEqual(posted.image_urls, ["data:image/png;base64,AQID", "data:image/png;base64,BAUG"]);
  assert.equal(posted.mask_url, "data:image/png;base64,BwgJ");
});

function imageEditForm(variant: string, fields: Record<string, string>, version = "2.5"): FormData {
  const form = new FormData();
  form.set("model", `fal-ai/openai/gpt-image-${version}/${variant}/edit`);
  form.set("prompt", "123");
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  form.append("image", new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }), "first.png");
  return form;
}

async function postImageEditForm(form: FormData) {
  return edits.POST(
    new Request("http://localhost/api/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${key.key}` },
      body: form,
    })
  );
}

for (const variant of ["flare", "sunburst"]) {
  test(`image edit multipart ${variant} accepts native numeric fields without fal_input`, async () => {
    const response = await postImageEditForm(
      imageEditForm(variant, {
        response_format: "url",
        num_images: "2",
        output_compression: "75",
        image_size: '{"width":1536,"height":1024}',
        enable_safety_checker: "false",
      })
    );
    assert.equal(response.status, 200, await response.clone().text());
    const posted = postedBody(`https://fal.run/openai/gpt-image-2.5/${variant}/edit`);
    await assertImageUrl(response);
    assert.equal(posted.num_images, 2);
    assert.equal(posted.output_compression, 75);
    assert.equal(posted.prompt, "123", "numeric-looking text must remain text");
    assert.equal(posted.enable_safety_checker, false);
    assert.deepEqual(posted.image_size, { width: 1536, height: 1024 });
    assert.deepEqual(posted.image_urls, ["data:image/png;base64,AQID"]);
  });
}

// Recorded from api.fal.ai/v1/models with expand=openapi-3.0 on 2026-11-07.
// Sunburst 2.6 declares GIF frame count 2–16 and duration 20–2000 ms as integers.
for (const [count, duration] of [
  [2, 20],
  [9, 205],
  [16, 2000],
]) {
  test(`image edit multipart GIF preserves numeric controls ${count}/${duration}`, async () => {
    const response = await postImageEditForm(
      imageEditForm(
        "sunburst",
        {
          output_format: "gif",
          frame_count: String(count),
          frame_duration_ms: String(duration),
        },
        "2.6"
      )
    );
    assert.equal(response.status, 200, await response.clone().text());
    const posted = postedBody("https://fal.run/openai/gpt-image-2.6/sunburst/edit");
    assert.equal(posted.output_format, "gif");
    assert.equal(posted.frame_count, count);
    assert.equal(posted.frame_duration_ms, duration, "provider owns rounding to 10 ms");
    assert.equal(posted.prompt, "123", "numeric-looking text must remain text");
    assert.deepEqual(posted.image_urls, ["data:image/png;base64,AQID"]);
  });
}

for (const field of ["frame_count", "frame_duration_ms"]) {
  const outsideBounds = field === "frame_count" ? ["1", "17"] : ["19", "2001"];
  for (const value of [
    "",
    " ",
    "NaN",
    "Infinity",
    "1e309",
    "9x",
    '"9"',
    "true",
    "null",
    "[]",
    "[9]",
    "{}",
    "0",
    "-1",
    "9.5",
    ...outsideBounds,
  ]) {
    test(`image edit multipart GIF rejects ${field}=${JSON.stringify(value)} before inference`, async () => {
      const response = await postImageEditForm(
        imageEditForm("sunburst", { output_format: "gif", [field]: value }, "2.6")
      );
      assert.equal(response.status, 400, await response.clone().text());
      assert.equal(
        sent.some((call) => call.url.startsWith("https://fal.run/")),
        false
      );
    });
  }
  test(`image edit multipart GIF does not coerce ${field} inside fal_input`, async () => {
    const response = await postImageEditForm(
      imageEditForm(
        "sunburst",
        {
          output_format: "gif",
          fal_input: JSON.stringify({ [field]: field === "frame_count" ? "9" : "200" }),
        },
        "2.6"
      )
    );
    assert.equal(response.status, 400, await response.clone().text());
    assert.equal(
      sent.some((call) => call.url.startsWith("https://fal.run/")),
      false
    );
  });
}

test("image edit multipart GIF preserves typed fal_input overrides", async () => {
  const response = await postImageEditForm(
    imageEditForm(
      "sunburst",
      {
        output_format: "gif",
        frame_count: "9",
        frame_duration_ms: "200",
        fal_input: JSON.stringify({ frame_count: 12, frame_duration_ms: 300 }),
      },
      "2.6"
    )
  );
  assert.equal(response.status, 200, await response.clone().text());
  const posted = postedBody("https://fal.run/openai/gpt-image-2.6/sunburst/edit");
  assert.equal(posted.frame_count, 12);
  assert.equal(posted.frame_duration_ms, 300);
});

for (const value of [
  "",
  " ",
  "NaN",
  "Infinity",
  "1e309",
  "2x",
  '"2"',
  "true",
  "null",
  "[]",
  "[2]",
  "{}",
  "0",
  "11",
  "1.5",
]) {
  test(`image edit multipart rejects invalid num_images ${JSON.stringify(value)} before inference`, async () => {
    const response = await postImageEditForm(imageEditForm("flare", { num_images: value }));
    assert.equal(response.status, 400, await response.clone().text());
    assert.equal(
      sent.some((call) => call.url.startsWith("https://fal.run/")),
      false
    );
  });
}

test("image edit multipart preserves typed fal_input overrides and nullable compression", async () => {
  const response = await postImageEditForm(
    imageEditForm("flare", {
      num_images: "2",
      output_compression: "null",
      fal_input: JSON.stringify({ num_images: 3, image_urls: ["data:image/png;base64,BAUG"] }),
    })
  );
  assert.equal(response.status, 200, await response.clone().text());
  const posted = postedBody("https://fal.run/openai/gpt-image-2.5/flare/edit");
  assert.equal(posted.num_images, 3);
  assert.equal(posted.output_compression, null);
  assert.deepEqual(posted.image_urls, ["data:image/png;base64,BAUG"]);
});

test("image edit multipart does not coerce strings inside fal_input", async () => {
  const response = await postImageEditForm(
    imageEditForm("flare", {
      fal_input: JSON.stringify({ num_images: "2" }),
    })
  );
  assert.equal(response.status, 400, await response.clone().text());
  assert.equal(
    sent.some((call) => call.url.startsWith("https://fal.run/")),
    false
  );
});

for (const variant of ["flare", "sunburst"]) {
  test(`image generation ${variant} route preserves explicit URL response format`, async () => {
    const response = await generateImage(
      new Request("http://localhost/api/v1/images/generations", {
        method: "POST",
        headers: { Authorization: `Bearer ${key.key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: `fal-ai/openai/gpt-image-2.5/${variant}/text-to-image`,
          prompt: "a blue cube",
          response_format: "url",
        }),
      })
    );
    assert.equal(response.status, 200, await response.clone().text());
    await assertImageUrl(response);
    assert.ok(
      sent.some(
        (call) => call.url === `https://fal.run/openai/gpt-image-2.5/${variant}/text-to-image`
      )
    );
  });
}
