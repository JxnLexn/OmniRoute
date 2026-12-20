import assert from "node:assert/strict";
import test from "node:test";

import { ChatAdmissionController } from "../../src/shared/middleware/chatBodyAdmission.ts";
import { withChatAdmission } from "../../src/shared/middleware/withChatAdmission.ts";

function request() {
  const body = JSON.stringify({ messages: [{ role: "user", content: "hello" }] });
  return new Request("http://localhost/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": String(body.length) },
    body,
  });
}

test("chat admission preserves route argument identity, order and missing values", async () => {
  const context = { params: Promise.resolve({ id: "route" }) };
  const marker = Symbol("marker");
  const handler = withChatAdmission(
    (_request, ...args: unknown[]) => {
      assert.equal(args.length, 4);
      assert.equal(args[0], context);
      assert.equal(args[1], undefined);
      assert.equal(args[2], 0);
      assert.equal(args[3], marker);
      return new Response(null, { status: 204 });
    },
    {
      controller: new ChatAdmissionController(1),
      largeBodyBytes: 16,
      hardMaxBytes: 1024,
      queueMs: 0,
    }
  );
  assert.equal((await handler(request(), context, undefined, 0, marker)).status, 204);
});

test("chat admission releases the lease when the handler throws a route argument", async () => {
  const controller = new ChatAdmissionController(1);
  const marker = { reason: "cancelled" };
  const handler = withChatAdmission(
    (_request, reason: unknown) => {
      assert.equal(controller.activeHeavy, 1);
      throw reason;
    },
    { controller, largeBodyBytes: 16, hardMaxBytes: 1024, queueMs: 0 }
  );
  await assert.rejects(
    async () => handler(request(), marker),
    (error: unknown) => error === marker
  );
  assert.equal(controller.activeHeavy, 0);
});
