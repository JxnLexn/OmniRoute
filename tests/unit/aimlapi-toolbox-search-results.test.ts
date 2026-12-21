import assert from "node:assert/strict";
import { test } from "node:test";

import { SEARCH_PROVIDERS } from "../../open-sse/config/searchRegistry.ts";
import {
  buildAimlapiSearchRequest,
  normalizeAimlapiSearchResponse,
} from "../../open-sse/handlers/search/aimlapiSearch.ts";

const config = SEARCH_PROVIDERS["aimlapi-search"];
const params = { query: "mountain trails", maxResults: config.maxMaxResults + 1 };

test("Toolbox search caps results and omits unset filters and unsupported freshness ranges", () => {
  for (const timeRange of [undefined, "any", "hour"]) {
    const { init } = buildAimlapiSearchRequest(config, {
      ...params,
      timeRange,
      token: "test-only",
    });
    assert.deepEqual(JSON.parse(String(init.body)).input, {
      query: params.query,
      numResults: config.maxMaxResults,
    });
  }
});

test("Toolbox search requires credentials before building the tool request", () => {
  assert.throws(() => buildAimlapiSearchRequest(config, params), /credentials are required/);
});

test("Toolbox search skips malformed rows without gaps in citation ranks", () => {
  const first = "https://example.test/first";
  const second = "https://example.test/second";
  const raw = {
    status: "completed",
    output: {
      results: [
        null,
        { url: first, markdown: null },
        { url: "not a URL" },
        { url: first, markdown: { markdown: 42 } },
        { url: second, description: "Second hit", markdown: { markdown: "# Second" } },
      ],
    },
  };
  const { results, totalResults } = normalizeAimlapiSearchResponse(
    raw,
    (provider, item, index, now) => {
      assert.equal(provider, "aimlapi-search");
      assert.equal(item.text_format, "markdown");
      assert.equal(item.full_text, index === 0 ? undefined : "# Second");
      return {
        title: item.title ?? item.url,
        url: item.url,
        snippet: item.snippet ?? "",
        position: index + 1,
        score: null,
        published_at: null,
        favicon_url: null,
        content: null,
        metadata: null,
        citation: { provider, retrieved_at: now, rank: index + 1 },
        provider_raw: null,
      };
    }
  );
  assert.equal(totalResults, null);
  assert.deepEqual(
    results.map((hit) => [hit.url, hit.snippet, hit.citation.rank]),
    [
      [first, "", 1],
      [second, "Second hit", 2],
    ]
  );
});

test("Toolbox search rejects failed runs and malformed result lists before mapping hits", () => {
  for (const data of [
    { status: "completed", is_error: true, output: { results: [{ url: "https://example.test" }] } },
    { status: "completed", output: { results: {} } },
  ]) {
    assert.throws(
      () => normalizeAimlapiSearchResponse(data, () => assert.fail("unexpected hit")),
      /incomplete or invalid search result/
    );
  }
});
