import test from "node:test";
import assert from "node:assert/strict";

const core = await import("../../src/lib/db/core.ts");
const { runJsonMigration } = await import("../../src/lib/db/jsonMigration.ts");

function storedOverrides(db: ReturnType<typeof core.getDbInstance>, id: string) {
  const row: unknown = db
    .prepare("SELECT rate_limit_overrides_json FROM provider_connections WHERE id = ?")
    .get(id);
  assert.ok(row && typeof row === "object" && "rate_limit_overrides_json" in row, "row must exist");
  return row.rate_limit_overrides_json;
}

test.afterEach(() => {
  try {
    core.resetDbInstance();
  } catch {
    // ignore — no instance open
  }
});

test.after(() => {
  try {
    core.resetDbInstance();
  } catch {
    // ignore — no instance open
  }
});

test("dashboard re-import stores rateLimitOverrides in rate_limit_overrides_json", () => {
  const db = core.getDbInstance();
  db.prepare("DELETE FROM provider_connections").run();
  try {
    runJsonMigration(db, {
      providerConnections: [
        {
          id: "dashboard-store-1",
          provider: "openai",
          authType: "apikey",
          rateLimitOverrides: { rpm: 90 },
        },
      ],
    });
    const stored = storedOverrides(db, "dashboard-store-1");
    assert.ok(typeof stored === "string");
    assert.deepEqual(JSON.parse(stored), { rpm: 90 });
  } finally {
    db.prepare("DELETE FROM provider_connections").run();
  }
});

test("dashboard re-import without overrides preserves existing rate_limit_overrides_json", () => {
  const db = core.getDbInstance();
  db.prepare("DELETE FROM provider_connections").run();
  try {
    runJsonMigration(db, {
      providerConnections: [
        {
          id: "dashboard-preserve-1",
          provider: "openai",
          authType: "apikey",
          rateLimitOverrides: { rpm: 77 },
        },
      ],
    });
    runJsonMigration(db, {
      providerConnections: [{ id: "dashboard-preserve-1", provider: "openai", authType: "apikey" }],
    });
    const stored = storedOverrides(db, "dashboard-preserve-1");
    assert.ok(typeof stored === "string");
    assert.deepEqual(JSON.parse(stored), { rpm: 77 });
  } finally {
    db.prepare("DELETE FROM provider_connections").run();
  }
});

test("dashboard re-import without overrides on a missing row stores NULL without error", () => {
  const db = core.getDbInstance();
  db.prepare("DELETE FROM provider_connections").run();
  try {
    runJsonMigration(db, {
      providerConnections: [{ id: "dashboard-missing-1", provider: "openai", authType: "apikey" }],
    });
    const stored = storedOverrides(db, "dashboard-missing-1");
    assert.equal(stored, null);
  } finally {
    db.prepare("DELETE FROM provider_connections").run();
  }
});

test("exported backup with rateLimitOverrides survives a dashboard re-import", () => {
  const db = core.getDbInstance();
  db.prepare("DELETE FROM provider_connections").run();
  try {
    const backup = {
      providerConnections: [
        {
          id: "dashboard-backup-1",
          provider: "openai",
          authType: "apikey",
          rateLimitOverrides: { rpm: 45, minTime: 200 },
        },
      ],
    };
    const exported: unknown = JSON.parse(JSON.stringify(backup));
    assert.deepStrictEqual(exported, backup);
    runJsonMigration(db, exported);
    const stored = storedOverrides(db, "dashboard-backup-1");
    assert.ok(typeof stored === "string");
    assert.deepEqual(JSON.parse(stored), {
      rpm: 45,
      minTime: 200,
    });
  } finally {
    db.prepare("DELETE FROM provider_connections").run();
  }
});
