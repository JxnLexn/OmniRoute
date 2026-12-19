// @vitest-environment node
import { expect, it, vi } from "vitest";
import { findCallers, findCallees } from "@/lib/copilot/codegraphKnowledge";
import { getCopilotTool } from "@/lib/copilot/tools";

vi.mock("@/lib/copilot/codegraphKnowledge", () => ({
  findCallers: vi.fn(),
  findCallees: vi.fn(),
}));

for (const [name, query] of [
  ["findCallers", findCallers],
  ["findCallees", findCallees],
] as const) {
  it(`${name} validates a symbol and forwards limits to the correct query`, async () => {
    const tool = getCopilotTool(name)!;
    const rows = [{ name }];
    const lookup = vi
      .mocked(query)
      .mockReturnValue({ success: true, data: rows, engine: "sqlite" });
    expect(await tool.handler({})).toBe("Please provide a symbol name.");
    expect(lookup).not.toHaveBeenCalled();
    expect(await tool.handler({ symbol: "run" })).toBe(JSON.stringify(rows, null, 2));
    expect(lookup).toHaveBeenLastCalledWith("run", 20);
    lookup.mockReturnValueOnce({ success: true, data: [], engine: "sqlite" });
    expect(await tool.handler({ symbol: "step", limit: 3 })).toBe("No results found.");
    expect(lookup).toHaveBeenLastCalledWith("step", 3);
  });
}
