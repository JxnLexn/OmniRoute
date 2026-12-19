import assert from "node:assert/strict";
import test from "node:test";

import { CodexAppServerClient } from "../../open-sse/executors/codex/appServerClient.ts";
import { fakeTransport, makeFakeSocket } from "./_helpers/codexAppServerFakes.ts";

test("out-of-order responses settle only the matching app-server request", async (t) => {
  const socket = makeFakeSocket();
  const client = new CodexAppServerClient({ websocketFn: fakeTransport(socket).fn });
  await client.connect("ws://x", "tok");
  t.after(() => client.close());

  const first = client.request("thread/list", {});
  const second = client.request("thread/read", {});
  const [list, read] = socket.sent;

  socket.emit({ id: -1, result: "unmatched" });
  socket.emit({ id: read.id, error: { code: 0, message: "missing thread" } });
  socket.emit({ id: read.id, result: "duplicate" });
  socket.emit({ id: list.id, result: { data: [] } });

  await assert.rejects(second, { message: "0: missing thread" });
  assert.deepEqual(await first, { data: [] });
});
