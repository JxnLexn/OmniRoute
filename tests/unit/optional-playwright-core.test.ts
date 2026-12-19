import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { loadPlaywrightCore } from "../../open-sse/utils/optionalPlaywrightCore.ts";

const missing = "Cannot find package 'playwright-core'";

async function loadWithFailure(failure: unknown) {
  const previous = process.env.DATA_DIR;
  process.env.DATA_DIR = join(tmpdir(), randomUUID());
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "playwright-core") throw failure;
      return next(specifier, context);
    },
  });
  try {
    await loadPlaywrightCore();
  } finally {
    hooks.deregister();
    if (previous === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previous;
  }
}

test("missing Playwright packages produce installation guidance for Node and bundled errors", async () => {
  for (const failure of [
    { code: "ERR_MODULE_NOT_FOUND", message: missing },
    new Error("Failed to load external module playwright-core: " + missing),
  ]) {
    await assert.rejects(loadWithFailure(failure), /browser-runtime optional pack is missing/);
  }
});

test("unrelated import failures propagate unchanged", async () => {
  for (const failure of [
    new Error(missing),
    { code: "ERR_MODULE_NOT_FOUND", message: "other dependency" },
    "unavailable",
  ]) {
    await assert.rejects(loadWithFailure(failure), (error: unknown) => error === failure);
  }
});
