/**
 * Integration tests — GET /api/memory/engine-status
 * Tests: 200 + valid MemoryEngineStatusSchema shape, 401 unauth.
 *
 * NOTE: We use the real engineStatus() here (no mocking) because:
 * 1. engineStatus() is a named ESM export that cannot be redefined via mock.method
 * 2. engineStatus() returns a valid structure even with no providers/embeddings configured
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MemoryEngineStatusSchema } from "@/shared/schemas/memory";
import { createManagementSessionHeaders } from "../helpers/managementSession.ts";

const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "omniroute-engine-status-"));
process.env.DATA_DIR = TEST_DATA_DIR;
process.env.API_KEY_SECRET = "test-secret-engine-status";

const core = await import("../../src/lib/db/core.ts");
const { updateSettings } = await import("@/lib/db/settings");
const localDb = { updateSettings };

// Import route AFTER setting DATA_DIR
const engineStatusRoute = await import("../../src/app/api/memory/engine-status/route.ts");
const { GET } = engineStatusRoute;

// ── Helpers ──

async function resetStorage() {
  core.resetDbInstance();
  fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  fs.mkdirSync(TEST_DATA_DIR, { recursive: true });
}

// ── Test lifecycle ──

test.beforeEach(async () => {
  await resetStorage();
  await localDb.updateSettings({ requireLogin: false });
});

test.after(async () => {
  await resetStorage();
  fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

// ── Tests ──

test("GET /api/memory/engine-status — 200 + valid MemoryEngineStatusSchema shape", async () => {
  const headers = await createManagementSessionHeaders();
  const req = new Request("http://localhost/api/memory/engine-status", {
    method: "GET",
    headers: Object.fromEntries(headers.entries()),
  });

  const res = await GET(req);
  assert.strictEqual(res.status, 200);

  const { keyword } = MemoryEngineStatusSchema.parse(await res.json());

  // FTS5 availability depends on the runtime probe.
  assert.ok(keyword.reason.length > 0, "keyword.reason should be non-empty");
  if (keyword.available) {
    assert.strictEqual(keyword.backend, "FTS5", "available keyword tier must report FTS5 backend");
  }
});

test("GET /api/memory/engine-status — 401 without auth when requireLogin=true", async () => {
  await localDb.updateSettings({ requireLogin: true, password: "hashed-pw" });

  const req = new Request("http://localhost/api/memory/engine-status", {
    method: "GET",
  });

  const res = await GET(req);
  assert.strictEqual(res.status, 401);
});
