import assert from "node:assert/strict";
import fs from "node:fs/promises";
import test from "node:test";

import { codexDesktopCatalogResponse } from "../../src/lib/cliTools/codexDesktopCatalog.ts";

const template = { models: [{ slug: "gpt-5.5", visibility: "list", priority: 1 }] };

test("non-list catalog responses retain only the hidden template", async (t) => {
  t.mock.method(fs, "readFile", async () => JSON.stringify(template));
  for (const body of [null, 42, [], { data: "invalid" }]) {
    const response = await codexDesktopCatalogResponse(Response.json(body));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      models: [{ slug: "gpt-5.5", visibility: "hide", priority: 2 }],
    });
  }
});

test("mixed catalog rows list only chat models and discard stale entity headers", async (t) => {
  t.mock.method(fs, "readFile", async () => JSON.stringify(template));
  const response = await codexDesktopCatalogResponse(
    Response.json(
      {
        data: [
          null,
          { id: 5 },
          { id: "ignored", type: "image" },
          { id: "demo/chat", type: "chat" },
        ],
      },
      { headers: { etag: "old", "content-length": "123" } }
    )
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("etag"), null);
  assert.equal(response.headers.get("content-length"), null);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const text = await response.text();
  assert.match(text, /"slug":"demo\/chat"/);
  assert.doesNotMatch(text, /ignored/);
});

test("malformed template JSON returns the catalog failure response", async (t) => {
  t.mock.method(fs, "readFile", async () => "{");
  const response = await codexDesktopCatalogResponse(Response.json({ data: [] }));
  assert.equal(response.status, 503);
  assert.match(await response.text(), /Codex Desktop model catalog unavailable/);
});
