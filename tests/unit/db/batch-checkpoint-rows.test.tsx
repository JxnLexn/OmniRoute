// @vitest-environment node
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterAll, expect, it, vi } from "vitest";
import {
  listBatches,
  listBatchItemCheckpoints,
  markBatchItemResult,
  markBatchItemError,
} from "@/lib/db/batches";
import { resetDbInstance } from "@/lib/db/core";

vi.mock("@/lib/db/core", async () => ({
  ...(await import("@/lib/db/caseMapping")),
  getDbInstance: () => db,
  resetDbInstance: () => db.close(),
}));
const db = new DatabaseSync(":memory:");
afterAll(() => resetDbInstance());

it("normalizes batch dates and reads checkpoint payloads in line order", () => {
  db.exec(
    "CREATE TABLE batches (id TEXT PRIMARY KEY, created_at TEXT, completed_at TEXT); INSERT INTO batches VALUES ('b','123','invalid');"
  );
  db.exec(readFileSync("src/lib/db/migrations/112_batch_item_checkpoints.sql", "utf8"));
  db.exec(`INSERT INTO batch_item_checkpoints VALUES
 ('b',2,NULL,'pending',NULL,NULL,1,1),
 ('b',1,NULL,'pending',NULL,NULL,1,1),
 ('b',3,NULL,'errored',NULL,'broken json',1,1)`);
  expect(listBatches()).toMatchObject([{ id: "b", createdAt: 123, completedAt: null }]);
  const item = { lineNumber: 1, customId: "one" };
  markBatchItemError("b", item, "retry");
  markBatchItemResult("b", item, { items: [0, false] });
  markBatchItemError("b", { lineNumber: 2, customId: null }, { reason: "failed" });
  expect(listBatchItemCheckpoints("b")).toMatchObject([
    {
      lineNumber: 1,
      customId: "one",
      status: "completed",
      result: { items: [0, false] },
      error: null,
    },
    { lineNumber: 2, customId: null, status: "errored", result: null, error: { reason: "failed" } },
    { lineNumber: 3, error: null },
  ]);
});
