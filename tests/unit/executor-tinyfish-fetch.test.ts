import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";

const { tinyfishFetch } = await import("../../open-sse/executors/tinyfish-fetch.ts");

// ── tinyfishFetch tests ─────────────────────────────────────────────────────

const tinyfishRequest = z.object({ urls: z.array(z.string()), format: z.string() });

function parseRequest(init: RequestInit) {
  assert.ok(typeof init.body === "string");
  return tinyfishRequest.parse(JSON.parse(init.body));
}

test("tinyfishFetch posts to api.fetch.tinyfish.ai with X-API-Key auth and a urls array", async () => {
  const originalFetch = globalThis.fetch;
  let captured: { url: string; init: RequestInit } | undefined;

  globalThis.fetch = async (url: RequestInfo | URL, init: RequestInit = {}) => {
    captured = { url: String(url), init };
    return new Response(
      JSON.stringify({
        results: [{ url: "https://example.com", text: "# Hello from TinyFish" }],
        errors: [],
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  };

  try {
    const result = await tinyfishFetch({
      url: "https://example.com",
      format: "markdown",
      includeMetadata: false,
      credentials: { apiKey: "tf-test-key" },
    });

    assert.equal(result.success, true);
    assert.ok(captured);
    assert.equal(captured.url, "https://api.fetch.tinyfish.ai");
    assert.equal(captured.init.method, "POST");
    const headers = new Headers(captured.init.headers);
    assert.equal(headers.get("X-API-Key"), "tf-test-key");
    const body = parseRequest(captured.init);
    assert.deepEqual(body.urls, ["https://example.com"]);
    assert.equal(body.format, "markdown");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("tinyfishFetch returns 401 error when no API key", async () => {
  const result = await tinyfishFetch({
    url: "https://example.com",
    format: "markdown",
    includeMetadata: false,
    credentials: {},
  });

  assert.equal(result.success, false);
  assert.equal(result.status, 401);
  assert.ok(!result.error?.includes("at /"), "error must not contain stack trace");
});

test("tinyfishFetch propagates non-200 status without stack trace", async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async () =>
    new Response("Forbidden", { status: 403, headers: { "content-type": "text/plain" } });

  try {
    const result = await tinyfishFetch({
      url: "https://example.com",
      format: "markdown",
      includeMetadata: false,
      credentials: { apiKey: "bad-key" },
    });

    assert.equal(result.success, false);
    assert.equal(result.status, 403);
    assert.ok(result.error, "should have error message");
    assert.ok(!result.error.includes("at /"), "error must not contain stack trace");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("tinyfishFetch parses results[0].text as content and includes metadata when requested", async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        results: [
          {
            url: "https://example.com",
            final_url: "https://example.com/",
            title: "Example Domain",
            description: "An example page",
            text: "# Example content",
          },
        ],
        errors: [],
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );

  try {
    const result = await tinyfishFetch({
      url: "https://example.com",
      format: "markdown",
      includeMetadata: true,
      credentials: { apiKey: "tf-key" },
    });

    assert.equal(result.success, true);
    assert.ok(result.data, "should have data");
    assert.equal(result.data.provider, "tinyfish");
    assert.ok(result.data.content.includes("Example content"));
    assert.equal(result.data.metadata?.title, "Example Domain");
    assert.equal(result.data.metadata?.description, "An example page");
    assert.equal(result.data.screenshot_url, null);
    assert.deepEqual(result.data.links, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("tinyfishFetch omits metadata when includeMetadata is false", async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        results: [{ url: "https://example.com", title: "Example", text: "content" }],
        errors: [],
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );

  try {
    const result = await tinyfishFetch({
      url: "https://example.com",
      format: "markdown",
      includeMetadata: false,
      credentials: { apiKey: "tf-key" },
    });

    assert.equal(result.success, true);
    assert.equal(result.data?.metadata, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("tinyfishFetch maps 'html' format to the html request format", async () => {
  const originalFetch = globalThis.fetch;
  let capturedBody: z.infer<typeof tinyfishRequest> | undefined;

  globalThis.fetch = async (_url: RequestInfo | URL, init: RequestInit = {}) => {
    capturedBody = parseRequest(init);
    return new Response(
      JSON.stringify({ results: [{ url: "https://example.com", text: "<html></html>" }] }),
      { status: 200 }
    );
  };

  try {
    await tinyfishFetch({
      url: "https://example.com",
      format: "html",
      includeMetadata: false,
      credentials: { apiKey: "tf-key" },
    });

    assert.ok(capturedBody);
    assert.equal(capturedBody.format, "html");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("tinyfishFetch falls back to markdown for unsupported 'links'/'screenshot' formats", async () => {
  const originalFetch = globalThis.fetch;
  let capturedBody: z.infer<typeof tinyfishRequest> | undefined;

  globalThis.fetch = async (_url: RequestInfo | URL, init: RequestInit = {}) => {
    capturedBody = parseRequest(init);
    return new Response(
      JSON.stringify({ results: [{ url: "https://example.com", text: "content" }] }),
      { status: 200 }
    );
  };

  try {
    const result = await tinyfishFetch({
      url: "https://example.com",
      format: "links",
      includeMetadata: false,
      credentials: { apiKey: "tf-key" },
    });

    assert.ok(capturedBody);
    assert.equal(capturedBody.format, "markdown");
    assert.equal(result.success, true);
    assert.deepEqual(result.data?.links, []);
    assert.equal(result.data?.screenshot_url, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("tinyfishFetch returns a failure when the URL is only present in the errors[] array", async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        results: [],
        errors: [{ url: "https://example.com", message: "could not reach host" }],
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );

  try {
    const result = await tinyfishFetch({
      url: "https://example.com",
      format: "markdown",
      includeMetadata: false,
      credentials: { apiKey: "tf-key" },
    });

    assert.equal(result.success, false);
    assert.equal(result.status, 502);
    assert.ok(result.error?.includes("could not reach host"));
    assert.ok(!result.error?.includes("at /"), "error must not contain stack trace");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("tinyfishFetch maps AbortError to a 504 timeout", async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async () => {
    const err = new Error("aborted");
    err.name = "AbortError";
    throw err;
  };

  try {
    const result = await tinyfishFetch({
      url: "https://example.com",
      format: "markdown",
      includeMetadata: false,
      credentials: { apiKey: "tf-key" },
    });

    assert.equal(result.success, false);
    assert.equal(result.status, 504);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
