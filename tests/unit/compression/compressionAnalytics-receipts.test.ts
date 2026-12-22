import assert from "node:assert/strict";
import test from "node:test";

import { createTempDataDir } from "../../_setup/tempDataDir.ts";

const { cleanup } = createTempDataDir("compression-receipts-");
test.after(cleanup);
const { getDbInstance } = await import("../../../src/lib/db/core.ts");
const { attachCompressionUsageReceipt, insertCompressionAnalyticsRow } =
  await import("../../../src/lib/db/compressionAnalytics.ts");

function insertRun(requestId: string) {
  insertCompressionAnalyticsRow({
    timestamp: "2026-03-01T10:00:00.000Z",
    mode: "standard",
    original_tokens: 1000,
    compressed_tokens: 700,
    tokens_saved: 300,
    request_id: requestId,
  });
}

function receipts(requestId: string) {
  return getDbInstance()
    .prepare<Record<string, unknown>>(
      `
    SELECT actual_prompt_tokens AS prompt, actual_completion_tokens AS completion,
           actual_total_tokens AS total, actual_cache_read_tokens AS cacheRead,
           actual_cache_write_tokens AS cacheWrite, receipt_source AS source
    FROM compression_analytics WHERE request_id = ? ORDER BY id
  `
    )
    .all(requestId)
    .map((row) => ({ ...row }));
}

test("a stream receipt updates only the last run for its request when timestamps tie", () => {
  insertRun("repeat");
  const [original] = receipts("repeat");
  insertRun("repeat");
  insertRun("unrelated");
  attachCompressionUsageReceipt(
    "repeat",
    {
      prompt_tokens: " 702.8 ",
      completion_tokens: 12.9,
      total_tokens: "invalid",
      cache_read_input_tokens: "23",
      cache_creation_input_tokens: -1,
      prompt_tokens_details: { cached_tokens: 99, cache_creation_tokens: 10 },
    },
    "stream"
  );

  assert.deepEqual(receipts("repeat"), [
    original,
    { prompt: 702, completion: 12, total: 714, cacheRead: 23, cacheWrite: 0, source: "stream" },
  ]);
  assert.deepEqual(receipts("unrelated"), [original]);
});

test("a valid total survives empty or nonfinite replacement receipts", () => {
  insertRun("total-only");
  attachCompressionUsageReceipt("total-only", {
    total_tokens: "42",
    cached_tokens: "5",
    prompt_tokens_details: { cached_tokens: 11 },
  });
  const expected = [
    {
      prompt: null,
      completion: null,
      total: 42,
      cacheRead: 5,
      cacheWrite: null,
      source: "provider",
    },
  ];
  assert.deepEqual(receipts("total-only"), expected);
  attachCompressionUsageReceipt("total-only", null);
  attachCompressionUsageReceipt(
    "total-only",
    {
      prompt_tokens: " ",
      completion_tokens: Infinity,
      total_tokens: "NaN",
      cached_tokens: 90,
    },
    "estimated"
  );
  assert.deepEqual(receipts("total-only"), expected);
});
