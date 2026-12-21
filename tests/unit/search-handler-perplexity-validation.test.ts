import assert from "node:assert/strict";
import { test } from "node:test";

import { SEARCH_PROVIDERS } from "../../open-sse/config/searchRegistry.ts";
import {
  buildPerplexityRequest,
  parsePerplexitySearchOptions,
} from "../../open-sse/handlers/search/perplexitySearch.ts";

const params = { query: "mountain trails", maxResults: 4 };

test("Perplexity accepts integer strings at the token limits and rejects values outside them", () => {
  assert.deepEqual(
    parsePerplexitySearchOptions({
      ...params,
      providerOptions: { max_tokens: "1000000", max_tokens_per_page: "1" },
    }),
    { options: { max_tokens: 1000000, max_tokens_per_page: 1 } }
  );
  for (const providerOptions of [
    { max_tokens: 0 },
    { max_tokens_per_page: 1000001 },
    { max_tokens: "1.5" },
  ]) {
    const result = parsePerplexitySearchOptions({ ...params, providerOptions });
    assert.equal(result.options, undefined);
    assert.match(result.error ?? "", /^Invalid Perplexity Search option:/);
  }
});

test("Perplexity rejects malformed dates and invalid language lists without partially applying other options", () => {
  for (const providerOptions of [
    { search_after_date_filter: "2026-03-15" },
    { last_updated_before_filter: "13/01/2026" },
    { search_language_filter: ["en", "pt-BR"] },
    { search_language_filter: Array(11).fill("en") },
  ]) {
    const result = parsePerplexitySearchOptions({
      ...params,
      providerOptions: { max_tokens: 500, ...providerOptions },
    });
    assert.equal(result.options, undefined);
    assert.match(result.error ?? "", /^Invalid Perplexity Search option:/);
  }
});

test("explicit language and recency filters take precedence over generic search settings", () => {
  const generic = { ...params, language: "english", timeRange: "week" };
  assert.match(parsePerplexitySearchOptions(generic).error ?? "", /two-letter ISO 639-1/);
  const request = buildPerplexityRequest(SEARCH_PROVIDERS["perplexity-search"], {
    ...generic,
    providerOptions: { search_language_filter: ["DE", "Fr"], search_recency_filter: "hour" },
  });
  assert.deepEqual(JSON.parse(String(request.init.body)), {
    query: params.query,
    max_results: 4,
    search_language_filter: ["de", "fr"],
    search_recency_filter: "hour",
  });
});

test("a region suffix is removed and unrestricted time and empty domains are omitted", () => {
  const request = buildPerplexityRequest(SEARCH_PROVIDERS["perplexity-search"], {
    ...params,
    language: "PT_BR",
    timeRange: "any",
    domainFilter: [],
  });
  assert.deepEqual(JSON.parse(String(request.init.body)), {
    query: params.query,
    max_results: 4,
    search_language_filter: ["pt"],
  });
});
