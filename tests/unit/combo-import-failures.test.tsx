// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";

import { POST } from "@/app/api/combos/import/route";
import { syncToCloud } from "@/lib/cloudSync";
import { ComboInvariantError } from "@/lib/combos/invariants";
import { importCombos } from "@/lib/db/combos";

vi.mock("@/lib/api/requireManagementAuth", () => ({ requireManagementAuth: async () => null }));
vi.mock("@/lib/db/combos", () => ({
  getCombos: async () => [],
  importCombos: vi.fn(async () => ({ created: [{ name: "example" }], removed: 0 })),
}));
vi.mock("@/lib/db/providers", () => ({
  getProviderConnections: async () => [{ provider: "openai" }],
}));
vi.mock("@/lib/db/settings", () => ({ isCloudEnabled: async () => true }));
vi.mock("@/shared/utils/machineId", () => ({ getConsistentMachineId: async () => "fixture" }));
vi.mock("@/lib/cloudSync", () => ({ syncToCloud: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function submit() {
  return POST(
    new Request("https://example.test/api/combos/import", {
      method: "POST",
      body: JSON.stringify({ combos: [{ name: "example", models: ["openai/gpt-4o"] }] }),
    })
  );
}

it("reports an invariant failure as a combo validation error", async () => {
  vi.mocked(importCombos).mockRejectedValueOnce(new ComboInvariantError("Invalid example"));
  const response = await submit();
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({
    error: { code: "COMBO_008", message: "Invalid example" },
  });
  expect(syncToCloud).not.toHaveBeenCalled();
});

it("keeps an unexpected storage rejection out of the response", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(importCombos).mockRejectedValueOnce({ message: "internal detail" });
  const response = await submit();
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: "Failed to import combos" });
  expect(syncToCloud).not.toHaveBeenCalled();
});

it("keeps the successful import result when cloud sync rejects", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.mocked(syncToCloud).mockRejectedValueOnce("offline");
  const response = await submit();
  expect(syncToCloud).toHaveBeenCalledOnce();
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ mode: "merge", created: ["example"] });
});
