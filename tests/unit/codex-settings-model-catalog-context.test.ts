import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  parseCodexConfig,
  readCodexContextWindow,
  setCodexContextWindow,
  stringifyCodexConfig,
  tryParseCodexConfig,
  withCodexConfigWrite,
} from "../../src/lib/cliTools/codexContextWindow.ts";

describe("Codex context config", () => {
  it("accepts only TOML integers within the inclusive window range", () => {
    for (const value of ["1", "100_000_000"]) {
      const doc = parseCodexConfig("model_context_window = " + value);
      assert.equal(readCodexContextWindow(doc), value === "1" ? 1 : 100_000_000);
    }
    for (const value of ["0", "-1", "100_000_001", "256000.0", '"256000"']) {
      const doc = parseCodexConfig("model_context_window = " + value);
      assert.equal(readCodexContextWindow(doc), null, value);
    }
  });

  it("handles malformed and absent configuration without inventing a window", () => {
    for (const input of [undefined, {}, "model_context_window = ["]) {
      const doc = tryParseCodexConfig(input);
      assert.equal(doc, null);
      assert.equal(readCodexContextWindow(doc), null);
    }
  });

  it("retains unrelated integer and float types when adding and clearing a window", () => {
    const original = parseCodexConfig("limit = 9007199254740993\nweight = 2.0");
    const doc = { ...original };
    setCodexContextWindow(doc, 128000);
    const saved = parseCodexConfig(stringifyCodexConfig(doc));
    assert.equal(saved.limit, BigInt("9007199254740993"));
    assert.equal(saved.weight, 2);
    assert.equal(saved.model_context_window, BigInt(128000));
    setCodexContextWindow(saved, null);
    assert.deepEqual(parseCodexConfig(stringifyCodexConfig(saved)), original);
  });

  it("serializes writes and lets the next writer proceed after a rejection", async () => {
    const events: string[] = [];
    const failure = new Error("write failed");
    const first = withCodexConfigWrite(async () => {
      events.push("start");
      await Promise.resolve();
      events.push("fail");
      throw failure;
    });
    const second = withCodexConfigWrite(async () => {
      events.push("next");
      return "saved";
    });
    await assert.rejects(first, (error) => error === failure);
    assert.equal(await second, "saved");
    assert.deepEqual(events, ["start", "fail", "next"]);
  });
});
