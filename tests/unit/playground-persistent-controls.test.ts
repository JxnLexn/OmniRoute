import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { handlePersistentJsonResponse } from "../../src/app/(dashboard)/dashboard/playground/components/tabs/chatTabPersistent.ts";
import {
  buildReasoningRequestFields,
  extractPersistentOutputText,
  isPersistentActiveStatus,
  resolveReasoningControls,
} from "../../src/app/(dashboard)/dashboard/playground/components/reasoningControlUtils.ts";

test("resolveReasoningControls hides Persistent when incompatible and surfaces unavailable reason", () => {
  const hidden = resolveReasoningControls({
    supportsThinking: false,
    supportsPersistent: false,
    persistentUnavailableReason: "Codex CLI >= 0.178.0 required",
  });
  assert.equal(hidden.show, false);
  assert.equal(hidden.supportsPersistent ?? false, false);
  assert.equal(hidden.persistentUnavailableReason, "Codex CLI >= 0.178.0 required");
});

test("buildReasoningRequestFields keeps ordinary effort/thinking unchanged and emits opt-in Persistent without fixed effort", () => {
  const specOpenAI = resolveReasoningControls({
    supportsThinking: true,
    effort_tiers: ["low", "medium", "high"],
    supportsPersistent: true,
    persistentTransport: "openai-responses",
  });
  assert.equal(specOpenAI.supportsPersistent, true);

  assert.deepEqual(
    buildReasoningRequestFields({ effort: "high", thinking: true, persistent: false }, specOpenAI),
    { effort: "high", thinking: true }
  );

  assert.deepEqual(
    buildReasoningRequestFields({ effort: "high", thinking: true, persistent: true }, specOpenAI),
    {
      persistent_mode: true,
      background: true,
      reasoning: { experimental: { persistent: { deadline: "24h" } } },
      tools: [{ type: "clock" }],
    }
  );

  const specAppServer = resolveReasoningControls({
    supportsThinking: true,
    effort_tiers: ["medium", "high"],
    supportsPersistent: true,
    persistentTransport: "codex-app-server",
  });
  assert.deepEqual(
    buildReasoningRequestFields({ effort: "high", persistent: true }, specAppServer),
    { persistent_mode: true, background: true }
  );
});

test("Persistent task status and output text helpers handle active and completed responses", () => {
  assert.equal(isPersistentActiveStatus("queued"), true);
  assert.equal(isPersistentActiveStatus("in_progress"), true);
  assert.equal(isPersistentActiveStatus("completed"), false);
  assert.equal(isPersistentActiveStatus("cancelled"), false);

  assert.equal(
    extractPersistentOutputText({
      output: [{ type: "message", content: [{ type: "output_text", text: "Done!" }] }],
    }),
    "Done!"
  );
});

test("en.json includes all Playground Persistent mode UI translation keys", () => {
  const enPath = path.resolve(process.cwd(), "src/i18n/messages/en.json");
  const messages = JSON.parse(fs.readFileSync(enPath, "utf8")) as {
    playground: Record<string, string>;
  };
  for (const key of [
    "persistentMode",
    "persistentModeHint",
    "persistentModeStatus",
    "persistentModeCancel",
  ]) {
    assert.equal(typeof messages.playground[key], "string", `missing playground.${key}`);
    assert.ok(messages.playground[key].length > 0);
  }
});

test("a queued Playground turn shares its callbacks and stops polling after completion", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1000 });
  const fetchStatus = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ status: "completed", output_text: "answer" })
  );
  const events: (string | number)[] = [];
  const pollRef: { current: ReturnType<typeof setInterval> | null } = { current: null };
  const handled = await handlePersistentJsonResponse({
    res: Response.json({ id: "turn/1", status: "queued" }),
    startTime: Date.now(),
    onText: (text) => events.push(text),
    onTaskState: (task) => events.push(task.id, task.status),
    onComplete: (elapsed) => events.push(elapsed),
    pollRef,
  });
  assert.equal(handled, true);
  assert.deepEqual(events, ["[queued]", "turn/1", "queued"]);
  assert.ok(pollRef.current);
  t.mock.timers.tick(2000);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(events, ["[queued]", "turn/1", "queued", "turn/1", "completed", "answer", 2000]);
  assert.equal(pollRef.current, null);
  t.mock.timers.tick(2000);
  assert.equal(fetchStatus.mock.callCount(), 1);
  assert.equal(fetchStatus.mock.calls[0].arguments[0], "/api/v1/responses/turn%2F1");
});
