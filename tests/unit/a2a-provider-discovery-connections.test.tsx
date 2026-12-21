// @vitest-environment node
import { expect, it, vi } from "vitest";
import { executeProviderDiscovery } from "@/lib/a2a/skills/providerDiscovery";
import type { A2ATask } from "@/lib/a2a/taskManager";

const connections = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/providers", () => ({ getProviderConnections: connections }));
vi.mock("@/shared/utils/circuitBreaker", () => ({ getAllCircuitBreakerStatuses: () => [] }));
vi.mock("@/shared/constants/providers", () => ({
  AI_PROVIDERS: { a: { name: "A" }, b: { name: "B" }, c: {} },
  IMAGE_ONLY_PROVIDER_IDS: new Set(),
  VIDEO_PROVIDER_IDS: new Set(),
  EMBEDDING_RERANK_PROVIDER_IDS: new Set(),
  SEARCH_PROVIDERS: {},
  AUDIO_ONLY_PROVIDERS: {},
  LOCAL_PROVIDERS: {},
}));
vi.mock("@omniroute/open-sse/config/providerRegistry.ts", () => ({
  REGISTRY: { a: {}, b: {}, c: {} },
}));

const task: A2ATask = {
  id: "example",
  skill: "provider-discovery",
  state: "working",
  input: { skill: "provider-discovery", messages: [] },
  artifacts: [],
  events: [],
  metadata: {},
  createdAt: "",
  updatedAt: "",
  expiresAt: "",
};

it("counts each configured provider once and treats only explicit false as inactive", async () => {
  connections.mockResolvedValueOnce([
    { provider: "a", isActive: false },
    { provider: "b", isActive: false },
    { provider: "b" },
    {},
    { provider: ["c"] },
  ]);
  const { metadata } = await executeProviderDiscovery(task);
  expect(metadata.configuredCandidates).toBe(2);
  expect(metadata.candidates.find((candidate) => candidate.id === "c")?.name).toBe("c");
  expect(
    metadata.candidates.map(({ id, active, configured }) => ({ id, active, configured }))
  ).toEqual([
    { id: "b", active: true, configured: true },
    { id: "a", active: false, configured: true },
    { id: "c", active: false, configured: false },
  ]);
});

it("retains the catalog when the connection lookup fails", async () => {
  connections.mockRejectedValueOnce(new Error("offline"));
  const { metadata } = await executeProviderDiscovery(task);
  expect(metadata.totalCandidates).toBe(3);
  expect(metadata.configuredCandidates).toBe(0);
  expect(metadata.candidates.every((candidate) => !candidate.active)).toBe(true);
});
