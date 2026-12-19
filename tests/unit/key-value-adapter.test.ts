import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const directory = mkdtempSync(join(tmpdir(), "credit-streak-"));
process.env.DATA_DIR = directory;
const { resetDbInstance } = await import("@/lib/db/core");
const { getPersistedCreditBalance, getAllPersistedCreditBalances, persistCreditBalance } =
  await import("@/lib/db/creditBalance");
const { getStreak, updateStreak } = await import("@/lib/gamification/streaks");

test.after(() => {
  resetDbInstance();
  rmSync(directory, { recursive: true, force: true });
});

test("credits and activity streaks remain independent for the same key", async () => {
  const id = "shared-id";
  persistCreditBalance(id, 12.5);
  assert.equal((await getStreak(id)).currentStreak, 0);
  assert.equal(await updateStreak(id), 1);
  assert.equal(getPersistedCreditBalance(id), 12.5);
  persistCreditBalance(id, 0);
  assert.equal(getAllPersistedCreditBalances().get(id), 0);
  assert.equal((await getStreak(id)).currentStreak, 1);
});
