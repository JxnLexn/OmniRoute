import assert from "node:assert/strict";
import { mock } from "node:test";
import { z } from "zod";

const payload = z.object({
  model: z.string(),
  input: z.record(z.string(), z.unknown()),
  parameters: z.record(z.string(), z.unknown()),
});

export function captureMediaRequest(url: Parameters<typeof fetch>[0], options: RequestInit = {}) {
  return {
    url: String(url),
    headers: new Headers(options.headers),
    body: payload.parse(JSON.parse(String(options.body))),
  };
}

export function mockMediaPolling() {
  return mock.method(
    globalThis,
    "setTimeout",
    <T extends unknown[]>(callback: (...args: T) => void, _delay: number, ...args: T) => {
      callback(...args);
      return 0;
    }
  );
}

export function assertMediaError(result: unknown, pattern: RegExp) {
  const failure = z.object({ status: z.literal(400), error: z.string() }).parse(result);
  assert.match(failure.error, pattern);
}
