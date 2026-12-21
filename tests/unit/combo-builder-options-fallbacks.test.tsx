// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/combos/builder/options/route";

const { options, stale, hidden } = vi.hoisted(() => ({
  options: vi.fn(),
  stale: vi.fn(),
  hidden: vi.fn(),
}));
vi.mock("@/lib/api/requireManagementAuth", () => ({ requireManagementAuth: async () => null }));
vi.mock("@/lib/combos/builderOptions", () => ({ getComboBuilderOptions: options }));
vi.mock("@/lib/combos/staleModelRefs", () => ({ findAllStaleComboModelRefs: stale }));
vi.mock("@/lib/combos/hiddenComboMembers", () => ({ findAllHiddenComboMemberRefs: hidden }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});
const request = new Request("https://example.test/api/combos/builder/options");

it.each(["stale", "hidden"])(
  "keeps other builder data when the %s lookup rejects",
  async (failed) => {
    options.mockResolvedValue({ providers: ["example"] });
    stale.mockResolvedValue([{ modelId: "old" }]);
    hidden.mockResolvedValue([{ modelId: "hidden" }]);
    (failed === "stale" ? stale : hidden).mockRejectedValueOnce(new Error("unavailable"));
    const response = await GET(request);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      providers: ["example"],
      staleComboRefs: failed === "stale" ? [] : [{ modelId: "old" }],
      hiddenComboRefs: failed === "hidden" ? [] : [{ modelId: "hidden" }],
    });
  }
);

it("returns the generic failure when the required options reject with a non-Error", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  options.mockRejectedValue("unavailable");
  stale.mockResolvedValue([]);
  hidden.mockResolvedValue([]);
  const response = await GET(request);
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: "Failed to fetch combo builder options" });
});
