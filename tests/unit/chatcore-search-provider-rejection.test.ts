import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dataDir = mkdtempSync(join(tmpdir(), "chat-executor-rejections-"));
process.env.DATA_DIR = dataDir;
const { resetDbInstance } = await import("../../src/lib/db/core.ts");
test.after(() => {
  resetDbInstance();
  rmSync(dataDir, { recursive: true, force: true });
});

// #17858: the shared chatCore leaf that turns the search-provider chat rejection into the typed
// 400 error result for every handleChatCore entry point, and rethrows everything else.

const { resolveChatExecutor } =
  await import("../../open-sse/handlers/chatCore/searchProviderRejection.ts");
const { SearchProviderChatError } = await import("../../open-sse/utils/searchProviderChatError.ts");
const { getExecutor } = await import("../../open-sse/executors/index.ts");

async function readRejection(response: Response) {
  const body: unknown = await response.json();
  assert.ok(body && typeof body === "object" && "error" in body);
  const { error } = body;
  assert.ok(error && typeof error === "object" && "code" in error);
  assert.equal(error.code, "search_provider_not_chat");
  return error;
}

test("passes the resolved executor through untouched", async () => {
  const executor = { name: "native" };
  const resolution = await resolveChatExecutor(async () => executor, "openai");
  assert.equal(resolution.executor, executor);
  assert.equal(resolution.rejected, null);
});

test("converts SearchProviderChatError into the typed 400 error result", async () => {
  const warnings: unknown[][] = [];
  const resolution = await resolveChatExecutor(
    async (provider: string) => {
      throw new SearchProviderChatError(provider);
    },
    "anysearch-search",
    { warn: (...args: unknown[]) => warnings.push(args) }
  );

  assert.equal(resolution.executor, null);
  const rejected = resolution.rejected;
  assert.ok(rejected);
  assert.equal(rejected.success, false);
  assert.equal(rejected.status, 400);
  assert.equal(rejected.response.status, 400);
  const error = await readRejection(rejected.response);
  assert.ok("type" in error && "message" in error && typeof error.message === "string");
  assert.equal(error.type, "invalid_request_error");
  assert.match(error.message, /anysearch-search/);
  assert.match(error.message, /use POST \/v1\/search instead\./);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0][0], "EXECUTOR");
});

test("converts the real getExecutor guard for a search-only provider", async () => {
  const resolution = await resolveChatExecutor(getExecutor, "anysearch-search");
  assert.equal(resolution.executor, null);
  assert.ok(resolution.rejected);
  assert.equal(resolution.rejected.status, 400);
  await readRejection(resolution.rejected.response);
});

test("rethrows any other executor-resolution error unchanged", async () => {
  const boom = Object.assign(new Error("provider retired"), { status: 410 });
  await assert.rejects(
    resolveChatExecutor(async () => {
      throw boom;
    }, "retired-provider"),
    (error: unknown) => error === boom
  );
});

test("rethrows a plain object with the search rejection code without logging a routing warning", async () => {
  const reason = { status: 400, code: "search_provider_not_chat" };
  const warnings: unknown[][] = [];
  await assert.rejects(
    resolveChatExecutor(() => Promise.reject(reason), "fixture", {
      warn: (...args: unknown[]) => warnings.push(args),
    }),
    (error: unknown) => error === reason
  );
  assert.deepEqual(warnings, []);
});
