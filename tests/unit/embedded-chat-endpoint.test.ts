import assert from "node:assert/strict";
import test from "node:test";
import { CliproxyapiExecutor } from "../../open-sse/executors/cliproxyapi.ts";
import { DarioExecutor } from "../../open-sse/executors/dario.ts";
import { resetDbInstance } from "../../src/lib/db/core.ts";

test.after(() => resetDbInstance());

class LocalCpa extends CliproxyapiExecutor {
  protected override async dispatchRequest(url: string) {
    return Response.json({ path: new URL(url).pathname });
  }
}
class LocalDario extends DarioExecutor {
  protected override async dispatchRequest(url: string) {
    return Response.json({ path: new URL(url).pathname });
  }
}

for (const Executor of [LocalCpa, LocalDario]) {
  test(Executor.name + " selects Messages for each independent Anthropic signal", async () => {
    const exec = new Executor();
    for (const body of [
      { system: "" },
      { thinking: null },
      { metadata: { user_id: "" } },
      { messages: [{ role: "user", content: [] }] },
    ]) {
      const result = await exec.execute({
        body,
        model: "test-model",
        stream: false,
        credentials: {},
      });
      assert.equal((await result.response.json()).path, "/v1/messages");
    }
  });
  test(Executor.name + " keeps ordinary chat and ignores later content arrays", async () => {
    const exec = new Executor();
    for (const body of [
      { metadata: {}, system: undefined, thinking: undefined },
      {
        messages: [
          { role: "user", content: "hello" },
          { role: "assistant", content: [] },
        ],
      },
    ]) {
      const result = await exec.execute({
        body,
        model: "test-model",
        stream: false,
        credentials: {},
      });
      assert.equal((await result.response.json()).path, "/v1/chat/completions");
    }
  });
}
