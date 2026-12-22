import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const directory = mkdtempSync(join(tmpdir(), "quota-reset-"));
const previous = process.env.DATA_DIR;
process.env.DATA_DIR = directory;
const { resetDbInstance } = await import("../../src/lib/db/core.ts");
const { createProviderConnection, getProviderConnectionById } =
  await import("../../src/lib/db/providers.ts");
const { getAntigravityFamilyCooldownUntil } =
  await import("../../open-sse/services/antigravityFamilyCooldown.ts");
const { markQuotaPreflightAccountUnavailable } =
  await import("../../src/sse/services/quotaPreflightUnavailable.ts");

test.after(() => {
  resetDbInstance();
  if (previous === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previous;
  rmSync(directory, { recursive: true, force: true });
});

const now = Date.parse("2030-01-01T00:00:00Z");
const future = new Date(now + 900_000).toISOString();

async function createConnection(provider: string) {
  const row = await createProviderConnection({ provider, name: provider, isActive: true });
  assert.ok(row && typeof row.id === "string");
  return row.id;
}

test("missing, invalid and expired resets use five minutes from preflight", async (t) => {
  const id = await createConnection("openai");
  t.mock.method(Date, "now", () => now);
  const expected = new Date(now + 300_000).toISOString();
  for (const resetAt of [
    null,
    "invalid",
    new Date(now - 1).toISOString(),
    new Date(now).toISOString(),
  ]) {
    const until = await markQuotaPreflightAccountUnavailable("openai", id, { resetAt }, null);
    assert.equal(until, expected);
  }
  const stored = await getProviderConnectionById(id);
  assert.equal(stored?.rateLimitedUntil, expected);
  assert.equal(stored?.lastError, "Quota preflight blocked: exhausted");
  assert.equal(stored?.lastErrorType, "quota_exhausted");
});

test("a future reset is preserved with the model and rounded quota percentage", async (t) => {
  const id = await createConnection("gemini");
  t.mock.method(Date, "now", () => now);
  const until = await markQuotaPreflightAccountUnavailable(
    "gemini",
    id,
    { resetAt: future, quotaPercent: 0.987 },
    "gemini-2.5-pro"
  );
  assert.equal(until, future);
  const stored = await getProviderConnectionById(id);
  assert.equal(stored?.rateLimitedUntil, future);
  assert.equal(stored?.lastError, "Quota preflight blocked for gemini-2.5-pro: 99%");
  assert.equal(stored?.testStatus, "unavailable");
});

test("Antigravity limits the affected family without cooling the whole account", async (t) => {
  const id = await createConnection("antigravity");
  t.mock.method(Date, "now", () => now);
  const until = await markQuotaPreflightAccountUnavailable(
    "antigravity",
    id,
    { resetAt: future },
    "claude-sonnet-4"
  );
  assert.equal(until, future);
  const stored = await getProviderConnectionById(id);
  assert.equal(stored?.rateLimitedUntil ?? null, null);
  assert.equal(
    getAntigravityFamilyCooldownUntil(stored?.providerSpecificData, "claude"),
    Date.parse(future)
  );
  assert.equal(getAntigravityFamilyCooldownUntil(stored?.providerSpecificData, "gemini"), null);
});
