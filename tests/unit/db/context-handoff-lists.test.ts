import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const directory = mkdtempSync(join(tmpdir(), "handoff-lists-"));
const previous = process.env.DATA_DIR;
process.env.DATA_DIR = directory;
const { getDbInstance, resetDbInstance } = await import("../../../src/lib/db/core.ts");
const { getHandoff, upsertHandoff } = await import("../../../src/lib/db/contextHandoffs.ts");

test.after(() => {
  resetDbInstance();
  if (previous === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previous;
  rmSync(directory, { recursive: true, maxRetries: 5 });
});

function readStoredLists(decisions: string, entities: string) {
  upsertHandoff({
    sessionId: "session",
    comboName: "combo",
    fromAccount: "source",
    summary: "summary",
    keyDecisions: [],
    taskProgress: "pending",
    activeEntities: [],
    messageCount: 1,
    model: "demo",
    warningThresholdPct: 0.85,
    generatedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
  });
  getDbInstance()
    .prepare(
      "UPDATE context_handoffs SET key_decisions = ?, active_entities = ? WHERE session_id = ? AND combo_name = ?"
    )
    .run(decisions, entities, "session", "combo");
  const row = getHandoff("session", "combo");
  assert.ok(row);
  return row;
}

test("mixed handoff lists retain order and duplicates while dropping empty strings", () => {
  const row = readStoredLists(
    JSON.stringify(["x", 0, "", false, null, "x"]),
    JSON.stringify([1, " ", true])
  );
  assert.deepEqual(row.keyDecisions, ["x", "0", "false", "null", "x"]);
  assert.deepEqual(row.activeEntities, ["1", " ", "true"]);
});

test("malformed and non-list fields fall back to empty lists independently", () => {
  const row = readStoredLists("[", '{"entry":"x"}');
  assert.deepEqual(row.keyDecisions, []);
  assert.deepEqual(row.activeEntities, []);
  const next = readStoredLists('["keep"]', '[{"toString":null}]');
  assert.deepEqual(next.keyDecisions, ["keep"]);
  assert.deepEqual(next.activeEntities, []);
});

test("model history reads the most recent run and clears only the selected session", async () => {
  const {
    recordSessionModelUsage,
    getLastSessionModel,
    getLastSessionModelUsage,
    deleteSessionModelHistory,
  } = await import("../../../src/lib/db/contextHandoffs.ts");
  assert.equal(getLastSessionModelUsage("first", "combo"), null);
  recordSessionModelUsage("first", "combo", "demo/a", "demo");
  recordSessionModelUsage("first", "combo", "demo/b", "demo");
  recordSessionModelUsage("other", "combo", "demo/c", "demo");
  assert.equal(getLastSessionModel("first", "combo"), "demo/b");
  const usage = getLastSessionModelUsage("first", "combo");
  assert.ok(usage);
  assert.equal(usage.modelStr, "demo/b");
  assert.equal(typeof usage.usedAtMs, "number");
  assert.equal(usage.sinceMs, usage.usedAtMs);
  assert.equal(deleteSessionModelHistory("first", "combo"), 2);
  assert.equal(getLastSessionModel("first", "combo"), null);
  assert.equal(getLastSessionModel("other", "combo"), "demo/c");
});
