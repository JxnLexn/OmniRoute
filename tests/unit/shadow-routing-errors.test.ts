import assert from "node:assert/strict";
import test from "node:test";

import {
  resolveShadowTargets,
  scheduleShadowRouting,
} from "../../open-sse/services/combo/shadowRouting.ts";
import type { ComboLogger, ResolvedComboTarget } from "../../open-sse/services/combo/types.ts";

const combo = { name: "shadow-errors", models: [] };
const target: ResolvedComboTarget = {
  kind: "model",
  stepId: "shadow",
  executionKey: "shadow",
  modelStr: "shadow",
  provider: "test",
  providerId: null,
  connectionId: null,
  weight: 1,
  label: null,
};

test("a non-Error snapshot failure warns synchronously and skips shadow dispatch", () => {
  const warnings: unknown[][] = [];
  const log: ComboLogger = {
    info: () => {},
    debug: () => {},
    warn: (...args) => warnings.push(args),
  };
  const body = {
    get messages(): never {
      throw "unreadable";
    },
  };
  let calls = 0;
  scheduleShadowRouting(
    combo,
    {},
    body,
    [target],
    async () => {
      calls++;
      return new Response();
    },
    undefined,
    "priority",
    log
  );
  assert.deepEqual(warnings, [
    ["COMBO", "Shadow routing skipped: failed to clone request body", { error: "unreadable" }],
  ]);
  assert.equal(calls, 0);
});

test(
  "a rejected shadow request logs the error message without the Error prefix",
  { timeout: 3000 },
  async () => {
    const warning = new Promise<unknown[]>((resolve) => {
      const log: ComboLogger = {
        info: () => {},
        debug: () => {},
        warn: (...args) => resolve(args),
      };
      scheduleShadowRouting(
        combo,
        {},
        {},
        [target],
        async () => {
          throw new Error("unavailable");
        },
        undefined,
        "priority",
        log
      );
    });
    assert.deepEqual(await warning, [
      "COMBO",
      "Shadow target shadow failed",
      { error: "unavailable" },
    ]);
  }
);

test("shadow routing ignores a single target supplied instead of a list", () => {
  const config = { shadowRouting: { enabled: true, targets: "test/shadow" } };
  assert.deepEqual(resolveShadowTargets(combo, config, []), []);
});
