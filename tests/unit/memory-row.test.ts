import assert from "node:assert/strict";
import test from "node:test";
import { rowToMemory, type MemoryRow } from "@/lib/memory/memoryRow";
import { MemoryType } from "@/lib/memory/types";

const date = "2026-01-02T03:04:05Z";
const row: MemoryRow = {
  id: "one",
  api_key_id: "scope",
  session_id: null,
  type: MemoryType.FACTUAL,
  key: null,
  content: "value",
  metadata: null,
  created_at: date,
  updated_at: date,
  expires_at: null,
};

test("legacy memory rows default missing access fields and malformed metadata", () => {
  for (const metadata of [null, " ", "broken", "null", "42"]) {
    assert.deepEqual(rowToMemory({ ...row, metadata }), {
      id: "one",
      apiKeyId: "scope",
      sessionId: "",
      type: MemoryType.FACTUAL,
      key: "",
      content: "value",
      metadata: {},
      createdAt: new Date(date),
      updatedAt: new Date(date),
      expiresAt: null,
      accessCount: 0,
      lastAccessedAt: null,
    });
  }
});

test("stored dates, usage and structured metadata survive row conversion", () => {
  const memory = rowToMemory({
    ...row,
    metadata: '{"labels":["a"]}',
    expires_at: date,
    access_count: 4,
    last_accessed_at: date,
  });
  assert.deepEqual(memory.metadata, { labels: ["a"] });
  assert.equal(memory.accessCount, 4);
  assert.deepEqual(memory.expiresAt, new Date(date));
  assert.deepEqual(memory.lastAccessedAt, new Date(date));
});
