import assert from "node:assert/strict";
import test from "node:test";

import { parseContext7LibraryUrl } from "../../open-sse/executors/context7-fetch.ts";

test("decodes the first topic and token values in parameter order", () => {
  assert.deepEqual(
    parseContext7LibraryUrl("org/docs?topic=C%2B%2B+guide&tokens=%31%32%33&topic=other&tokens=800"),
    { libraryId: "/org/docs", topic: "C++ guide", tokens: 123 }
  );
});

test("later values do not replace empty or malformed first parameters", () => {
  assert.deepEqual(parseContext7LibraryUrl("/org/docs?topic=&topic=other&tokens=1.5&tokens=200"), {
    libraryId: "/org/docs",
  });
});

test("applies bounds after decoding query parameters", () => {
  const topic = "%20".repeat(199) + "%26last";
  assert.deepEqual(parseContext7LibraryUrl(`/org/docs?topic=${topic}&tokens=0000`), {
    libraryId: "/org/docs",
    topic: " ".repeat(199) + "&",
    tokens: 100,
  });
});
