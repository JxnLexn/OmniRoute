import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// Split-guard for the codex executor tool-normalization extraction.
// The hosted-tool passthrough + free-plan gating live in codex/tools.ts (self-contained,
// console.debug only). codex.ts re-exports them so external importers keep the path.
const HERE = dirname(fileURLToPath(import.meta.url));
const EXE = join(HERE, "../../open-sse/executors");

test("leaf hosts the tool normalizers and does not import the host", () => {
  const src = readFileSync(join(EXE, "codex/tools.ts"), "utf8");
  assert.match(src, /export function normalizeCodexTools\b/);
  assert.match(src, /export function isCodexFreePlan\b/);
  assert.doesNotMatch(src, /from "\.\.\/codex\.ts"/);
});

test("codex.ts re-exports them for external importers", () => {
  const host = readFileSync(join(EXE, "codex.ts"), "utf8");
  assert.match(host, /export \{[^}]*normalizeCodexTools[^}]*\} from "\.\/codex\/tools\.ts"/s);
});

test("both import paths resolve to the same function", async () => {
  const viaHost = (await import("../../open-sse/executors/codex.ts")).normalizeCodexTools;
  const viaLeaf = (await import("../../open-sse/executors/codex/tools.ts")).normalizeCodexTools;
  assert.equal(viaHost, viaLeaf);
});

test("mixed tools preserve order, object identity and explicit flat overrides", async () => {
  const { normalizeCodexTools } = await import("../../open-sse/executors/codex/tools.ts");
  const namespace = { type: "namespace", tools: [null, { name: " lookup " }] };
  const custom = { type: "custom", name: " edit " };
  const fn: Record<string, unknown> = {
    type: "function",
    name: " flat ",
    strict: null,
    defer_loading: false,
    function: {
      name: "nested",
      description: "nested description",
      strict: true,
      defer_loading: true,
    },
  };
  const choice = { type: "function", name: "lookup" };
  const body = {
    tools: [namespace, { type: "function", name: " " }, fn, custom],
    tool_choice: choice,
  };
  normalizeCodexTools(body, { preserveCustomTools: true, defaultFunctionStrict: true });
  assert.equal(body.tools.length, 3);
  assert.equal(body.tools[0], namespace);
  assert.equal(body.tools[1], fn);
  assert.equal(body.tools[2], custom);
  assert.equal(body.tool_choice, choice);
  assert.equal(custom.name, "edit");
  assert.equal(fn.name, "flat");
  assert.equal(fn.strict, null);
  assert.equal(fn.defer_loading, false);
  assert.equal(fn.description, "nested description");
  assert.equal("function" in fn, false);
});
