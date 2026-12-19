import assert from "node:assert/strict";
import test from "node:test";

import { createPreparedRequestLogger } from "../../open-sse/utils/providerRequestLogging.ts";
import { resetDbInstance } from "../../src/lib/db/core.ts";

test.after(() => resetDbInstance());

async function captured(body: unknown) {
  const logger = createPreparedRequestLogger(
    { logTargetRequest() {} },
    { id: null, model: "test", provider: "test", connectionId: null }
  );
  await logger.capture({
    url: "https://example.invalid",
    headers: {},
    body,
    bodyString: JSON.stringify(body),
  });
  return logger;
}

test("captured tool aliases remain available without changing serialized request data", async () => {
  const body = { messages: [] };
  const logger = await captured(body);
  const aliases = new Map([["Search", "search"]]);
  const fallback = Object.defineProperty({}, "_toolNameMap", { value: aliases });
  assert.equal(logger.body(fallback), body);
  assert.equal(Object.getOwnPropertyDescriptor(body, "_toolNameMap")?.value, aliases);
  assert.equal(JSON.stringify(body), '{"messages":[]}');
});

test("existing alias maps win and primitive captures are left alone", async () => {
  const aliases = new Map([["Read", "read"]]);
  const body = { _toolNameMap: aliases };
  const fallback = { _toolNameMap: new Map([["Other", "other"]]) };
  const logger = await captured(body);
  assert.equal(logger.body(fallback), body);
  assert.equal(body._toolNameMap, aliases);
  const primitive = await captured("text");
  assert.equal(primitive.body(fallback), "text");
});
