// @vitest-environment node
import { expect, it, vi } from "vitest";
import { createVirtualAutoCombo, type AutoRoutingState } from "@/sse/handlers/autoRouting";

vi.mock("@/lib/db/readCache", () => ({}));
vi.mock("@/shared/utils/featureFlags", () => ({
  isAutoRequestResolvedCapabilitiesEnabled: () => false,
}));
vi.mock("@/sse/utils/logger", () => ({ info: vi.fn(), error: vi.fn() }));
vi.mock("@omniroute/open-sse/services/combo/decisionTrace.ts", () => ({
  createInvocationId: () => "trace",
  startComboTrace: vi.fn(),
  startAutoEvaluationTrace: vi.fn(),
}));
const factory = vi.hoisted(() => vi.fn());
vi.mock("@omniroute/open-sse/services/autoCombo/virtualFactory.ts", () => ({
  createVirtualAutoCombo: factory,
}));

const state: AutoRoutingState = {
  model: "auto/example",
  isAutoRouting: true,
  recognizedBuiltInAuto: false,
  response: null,
};
it("preserves stored routes and rejects an unknown automatic route without a stored combo", async () => {
  const saved = { name: "legacy", models: ["x"] };
  expect(await createVirtualAutoCombo(state, saved)).toBe(saved);
  expect(await createVirtualAutoCombo({ ...state, isAutoRouting: false }, null)).toBeNull();
  const rejection = await createVirtualAutoCombo(state, null);
  expect(rejection).toBeInstanceOf(Response);
  if (rejection instanceof Response) expect(rejection.status).toBe(400);
  expect(factory).not.toHaveBeenCalled();
});
it("assigns the channel and trace to a virtual combo and returns null on factory failure", async () => {
  const builtIn = { ...state, model: "auto", recognizedBuiltInAuto: true };
  factory.mockResolvedValueOnce({ models: [] }).mockRejectedValueOnce("unavailable");
  expect(await createVirtualAutoCombo(builtIn, null)).toMatchObject({
    name: "auto",
    id: "auto",
    traceInvocationId: "trace",
  });
  expect(await createVirtualAutoCombo(builtIn, null)).toBeNull();
});
