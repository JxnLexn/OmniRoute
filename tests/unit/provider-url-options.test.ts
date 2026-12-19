import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dataDir = mkdtempSync(join(tmpdir(), "url-options-"));
process.env.DATA_DIR = dataDir;
const { resetDbInstance } = await import("@/lib/db/core");
test.after(() => {
  resetDbInstance();
  rmSync(dataDir, { recursive: true, force: true });
});
const { resolveBaseUrl, resolveChatUrl } = await import("@/lib/providers/validation/urlHelpers");

test("provider URLs prefer a nonempty override and fall back to the registry", () => {
  const registry = { baseUrl: "https://default.example/v1/" };
  assert.equal(
    resolveBaseUrl(registry, { baseUrl: " https://override.example/ " }),
    "https://override.example"
  );
  assert.equal(resolveBaseUrl(registry, { baseUrl: "" }), "https://default.example/v1");
  assert.equal(resolveBaseUrl(null), "");
});

test("compatible providers prefer a custom path over the responses endpoint", () => {
  const provider = "openai-compatible-example";
  const base = "https://example.test/v1/";
  assert.equal(
    resolveChatUrl(provider, base, { chatPath: "/custom", apiType: "responses" }),
    "https://example.test/v1/custom"
  );
  assert.equal(
    resolveChatUrl(provider, base, { apiType: "responses" }),
    "https://example.test/v1/responses"
  );
  assert.equal(resolveChatUrl(provider, base), "https://example.test/v1/chat/completions");
  assert.equal(
    resolveChatUrl("other", base, { chatPath: "/custom" }),
    "https://example.test/v1/chat/completions"
  );
});
