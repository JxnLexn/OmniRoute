import { expect, it, vi } from "vitest";
import { DEFAULT_WEIGHTS } from "@omniroute/open-sse/services/autoCombo/scoring";

vi.mock("@omniroute/open-sse/services/autoCombo/builtinCatalog", () => ({
  AUTO_TEMPLATE_VARIANTS: { "auto/example": {} },
  AUTO_SUFFIX_VARIANTS: ["auto/failed"],
  AUTO_FAMILY_IDS: [],
  prepareBuiltinAutoComboInputs: async () => ({}),
  createBuiltinAutoCombo: async (name: string) => {
    if (name === "auto/failed") throw new Error("unavailable");
    return { models: [{ model: "example" }], weights: DEFAULT_WEIGHTS, explorationRate: 0.1 };
  },
}));

it("prints the scoring weights and an empty pack for a failed template", async () => {
  const output = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    await import("../../scripts/ad-hoc/dump-auto-combos");
    expect(output).toHaveBeenCalledTimes(1);
    expect(JSON.parse(output.mock.calls[0][0])).toEqual([
      {
        template: "auto/example",
        candidateCount: 1,
        models: ["example"],
        weightPack: DEFAULT_WEIGHTS,
        explorationRate: 0.1,
      },
      {
        template: "auto/failed",
        candidateCount: 0,
        models: [],
        weightPack: {},
        explorationRate: 0,
      },
    ]);
  } finally {
    output.mockRestore();
  }
});
