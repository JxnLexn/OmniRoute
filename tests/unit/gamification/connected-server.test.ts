import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const directory = mkdtempSync(join(tmpdir(), "community-"));
process.env.DATA_DIR = directory;
const { getDbInstance, resetDbInstance } = await import("@/lib/db/core");
const { pushScore, syncLeaderboard } = await import("@/lib/gamification/servers");

test.after(() => {
  resetDbInstance();
  rmSync(directory, { recursive: true, force: true });
});

test("leaderboard reads and score writes only contact the selected connected server", async (t) => {
  const insert = getDbInstance().prepare(
    "INSERT INTO community_servers (id,name,url,api_key_hash,status) VALUES (?,?,?,?,?)"
  );
  for (const status of ["connected", "disconnected", "error"]) {
    insert.run(status, status, `https://${status}.example`, "test-" + status, status);
  }
  const urls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    urls.push(url);
    return Response.json({ entries: [] });
  });
  const error = "Server not found or not connected";
  for (const id of ["missing", "disconnected", "error"]) {
    assert.deepEqual(await syncLeaderboard(id), { synced: 0, errors: [error] });
    assert.deepEqual(await pushScore(id, "player", 1), { success: false, error });
  }
  assert.deepEqual(urls, []);
  assert.deepEqual(await syncLeaderboard("connected"), { synced: 0, errors: [] });
  assert.deepEqual(await pushScore("connected", "player", 1), { success: true });
  assert.deepEqual(urls, [
    "https://connected.example/api/gamification/federation/leaderboard",
    "https://connected.example/api/gamification/federation/score",
  ]);
});
