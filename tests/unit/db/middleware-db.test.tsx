// @vitest-environment node
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterAll, expect, it, vi } from "vitest";
import {
  getHookLogs,
  getEnabledMiddlewareHooks,
  recordHookExecution,
  getMiddlewareHook,
  deleteMiddlewareHook,
} from "@/lib/db/middleware";
import { resetDbInstance } from "@/lib/db/core";

vi.mock("@/lib/db/core", () => ({ getDbInstance: () => db, resetDbInstance: () => db.close() }));
const db = new DatabaseSync(":memory:");
afterAll(() => resetDbInstance());

it("maps hook flags, filters logs before limiting and clears a previous failure", () => {
  db.exec(readFileSync("src/lib/db/migrations/065_middleware_hooks.sql", "utf8"));
  db.exec(`INSERT INTO middleware_hooks(name,enabled) VALUES ('first',1),('second',0);
 INSERT INTO middleware_logs(id,hook_name,request_id,duration_ms,mutated,skipped,error,timestamp) VALUES
 ('a','first','one',7,1,0,NULL,'2025-01-01'),
 ('b','second','two',0,0,1,'skipped','2025-01-02');`);
  expect(getEnabledMiddlewareHooks().map((h) => h.name)).toEqual(["first"]);
  expect(getHookLogs(undefined, 1)).toMatchObject([
    { id: "b", mutated: false, skipped: true, error: "skipped" },
  ]);
  expect(getHookLogs("first", 1)).toEqual([
    {
      id: "a",
      hookName: "first",
      requestId: "one",
      durationMs: 7,
      mutated: true,
      skipped: false,
      error: null,
      timestamp: "2025-01-01",
    },
  ]);
  recordHookExecution("first", "failure");
  expect(getMiddlewareHook("first")?.lastError).toBe("failure");
  recordHookExecution("first");
  expect(getMiddlewareHook("first")).toMatchObject({ runCount: 2, lastError: undefined });
  expect(deleteMiddlewareHook("first")).toBe(true);
  expect(getHookLogs("first")).toEqual([]);
});
