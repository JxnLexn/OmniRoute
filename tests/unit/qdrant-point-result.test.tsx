// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { deleteSemanticMemoryPoint, upsertSemanticMemoryPoint } from "@/lib/memory/qdrant";

vi.mock("@/lib/db/settings", () => ({
  getSettings: async () => ({
    qdrantEnabled: true,
    qdrantHost: "qdrant.invalid",
    qdrantEmbeddingModel: "stub/model",
  }),
}));
vi.mock("@/lib/embeddings/service", () => ({
  createEmbeddingResponse: async () => Response.json({ data: [{ embedding: [1] }] }),
}));

afterEach(() => vi.unstubAllGlobals());

const point = {
  id: "point",
  apiKeyId: "",
  sessionId: "",
  key: "key",
  content: "text",
  metadata: {},
  createdAt: "2026-01-01T00:00:00Z",
  expiresAt: null,
};

for (const [method, write] of [
  ["PUT", () => upsertSemanticMemoryPoint(point)],
  ["POST", () => deleteSemanticMemoryPoint(point.id)],
] as const) {
  it(`Qdrant ${method} reports latency and bounds response errors`, async () => {
    const responses = [
      new Response(null, { status: 204 }),
      new Response("x".repeat(301), { status: 400 }),
      new Response(null, { status: 503 }),
    ];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      if (init.method === "GET") return Response.json({});
      expect(init.method).toBe(method);
      return responses.shift();
    });
    const latencyMs = expect.any(Number);
    expect(await write()).toEqual({ ok: true, latencyMs });
    expect(await write()).toEqual({ ok: false, latencyMs, error: "x".repeat(300) });
    expect(await write()).toEqual({ ok: false, latencyMs, error: "HTTP 503" });
  });
}
