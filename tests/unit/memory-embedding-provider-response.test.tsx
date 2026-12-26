// @vitest-environment node
import { expect, it, vi } from "vitest";
import { createEmbeddingResponse } from "@/lib/embeddings/service";
import { embedRemote } from "@/lib/memory/embedding/remote";

vi.mock("@/lib/embeddings/service", () => ({ createEmbeddingResponse: vi.fn() }));

const model = "example/embedding";
const respond = vi.mocked(createEmbeddingResponse);

it("clips the request and converts only the first returned vector", async () => {
  respond.mockResolvedValueOnce(
    Response.json({ data: [{ embedding: [0.5, -1] }, { embedding: [2] }] })
  );
  const result = await embedRemote("x".repeat(20001), model);
  expect(respond).toHaveBeenLastCalledWith({ model, input: "x".repeat(20000) }, undefined);
  expect(result).toMatchObject({
    source: "remote",
    model,
    dimensions: 2,
    cached: false,
    vector: new Float32Array([0.5, -1]),
  });
});

it.each([
  [401, "no_key"],
  [403, "no_key"],
  [429, "rate_limited"],
  [503, "request_failed"],
] as const)("maps HTTP %i without reading the error body", async (status, reason) => {
  const response = new Response("unused", { status });
  respond.mockResolvedValueOnce(response);
  expect(await embedRemote("hello", model)).toMatchObject({ model, source: "remote", reason });
  expect(response.bodyUsed).toBe(false);
});

it("reports an empty result as a request failure", async () => {
  respond.mockResolvedValueOnce(Response.json({ data: [] }));
  expect(await embedRemote("hello", model)).toMatchObject({
    model,
    source: "remote",
    reason: "request_failed",
  });
});
