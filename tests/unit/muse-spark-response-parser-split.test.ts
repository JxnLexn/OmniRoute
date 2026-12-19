import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// Split-guard for the muse-spark-web Meta AI response-parser extraction.
// The pure SSE/JSON parsing + content/reasoning/error extraction lives in
// muse-spark-web/response-parser.ts (no host state/fetch/auth). Host imports it back.
const HERE = dirname(fileURLToPath(import.meta.url));
const EXE = join(HERE, "../../open-sse/executors");
const HOST = join(EXE, "muse-spark-web.ts");
const LEAF = join(EXE, "muse-spark-web/response-parser.ts");

test("leaf hosts the parser and does not import the host", () => {
  const src = readFileSync(LEAF, "utf8");
  for (const sym of ["parseMetaAiResponseText", "parseMetaSseFrames", "isRecord"]) {
    assert.match(src, new RegExp(`export function ${sym}\\b`));
  }
  assert.doesNotMatch(src, /from "\.\.\/muse-spark-web\.ts"/);
});

test("host imports the parser back from the leaf", () => {
  const host = readFileSync(HOST, "utf8");
  assert.match(host, /from "\.\/muse-spark-web\/response-parser\.ts"/);
});

test("parseMetaAiResponseText tolerates empty input", async () => {
  const { parseMetaAiResponseText } =
    await import("../../open-sse/executors/muse-spark-web/response-parser.ts");
  const out = parseMetaAiResponseText("", false);
  assert.equal(typeof out, "object");
});

test("Meta AI deltas skip repeats, preserve replacements and separate reasoning", async () => {
  const { parseMetaAiResponseText } =
    await import("../../open-sse/executors/muse-spark-web/response-parser.ts");
  const frames = [
    ["one", "step"],
    ["one", "step"],
    ["one two", "step two"],
    ["new", "new"],
  ]
    .map(([content, reasoning]) => {
      const sendMessageStream = { __typename: "AssistantMessage", content, reasoning };
      return "data: " + JSON.stringify({ data: { sendMessageStream } }) + "\n\n";
    })
    .join("");
  const result = parseMetaAiResponseText(frames, true);
  assert.equal(result.content, "new");
  assert.deepEqual(result.deltas, ["one", " two", "new"]);
  assert.equal(result.reasoningContent, "step two");
  assert.deepEqual(result.reasoningDeltas, ["step", " two"]);
  assert.deepEqual(parseMetaAiResponseText(frames, false).reasoningDeltas, []);
});

test("payload errors survive non-assistant frames and yield to assistant errors", async () => {
  const { parseMetaAiResponseText } =
    await import("../../open-sse/executors/muse-spark-web/response-parser.ts");
  const frame = (value: unknown) => "data: " + JSON.stringify(value) + "\n\n";
  const prefix =
    frame({ errors: [null, { message: " first " }, { message: "second" }] }) +
    frame({ data: { sendMessageStream: { __typename: "UserMessage", content: "skip" } } });
  const result = parseMetaAiResponseText(prefix, false);
  assert.equal(result.content, "");
  assert.equal(result.errorMessage, "Meta AI returned an error: first");
  const error = { code: "FAILED", message: "later" };
  const last = frame({ data: { sendMessageStream: { __typename: "AssistantMessage", error } } });
  const final = parseMetaAiResponseText(prefix + last, false);
  assert.equal(final.errorCode, "FAILED");
  assert.equal(final.errorMessage, "Meta AI returned an error: later");
});
