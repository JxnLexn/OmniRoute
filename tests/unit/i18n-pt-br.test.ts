import { describe, it } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

import { localeParityOptions } from "../_helpers/localeParityMode.ts";

function isMessageGroup(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readMessages(locale: "en" | "pt-BR") {
  const file = path.resolve("src/i18n/messages", `${locale}.json`);
  const messages: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.ok(isMessageGroup(messages), `Expected a JSON object in ${file}`);
  return messages;
}

function flatten(obj: Record<string, unknown>, prefix = ""): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    const v = obj[k];
    if (isMessageGroup(v)) {
      Object.assign(out, flatten(v, key));
    } else {
      out[key] = v;
    }
  }
  return out;
}

describe("i18n pt-BR integrity", () => {
  it("should be a valid JSON file", () => {
    const json = readMessages("pt-BR");
    assert.ok(isMessageGroup(json.common));
    assert.ok(isMessageGroup(json.settings));
  });

  it("should contain critical keys for the dashboard", () => {
    const messages = readMessages("pt-BR");
    for (const [group, key] of [
      ["settings", "routingAntigravitySignatureDesc"],
      ["agents", "howToUseStep1"],
      ["cache", "loadingCacheAria"],
      ["analytics", "usageAnalyticsTitle"],
    ]) {
      const section = messages[group];
      assert.ok(isMessageGroup(section), `Missing message group: ${group}`);
      const message = section[key];
      assert.ok(
        typeof message === "string" && message.length > 0,
        `Missing message: ${group}.${key}`
      );
    }
  });

  // Regression guard for #6695: en.json gained 194 keys that were never
  // mirrored into pt-BR.json (i18n:sync-ui was not re-run), and the
  // i18n-ui-coverage CI gate is a percentage threshold (80%) so it stayed
  // green at 93.8% coverage despite the gap. This asserts full key parity
  // so a future drift fails loudly instead of silently degrading coverage.
  // Since 2026-11-13 a release-mode assertion: feature PRs add keys to en.json only and the
  // release refresh completes pt-BR (tests/_helpers/localeParityMode.ts).
  it("should contain every key present in en.json (no drift, #6695)", localeParityOptions(), () => {
    const enFlat = flatten(readMessages("en"));
    const ptFlat = flatten(readMessages("pt-BR"));

    const missing = Object.keys(enFlat).filter((k) => !(k in ptFlat));

    assert.strictEqual(
      missing.length,
      0,
      `pt-BR.json is missing ${missing.length} keys present in en.json. Sample: ${missing
        .slice(0, 10)
        .join(", ")}`
    );
  });
});
