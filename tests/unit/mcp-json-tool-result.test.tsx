// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

import { logToolCall } from "../../open-sse/mcp-server/audit.ts";
import { omniRouteFetch } from "../../open-sse/mcp-server/internalFetch.ts";
import { handleGetComboMetrics } from "../../open-sse/mcp-server/tools/opsTools.ts";
import { handleXSearch } from "../../open-sse/mcp-server/tools/webTools.ts";

vi.mock("../../open-sse/mcp-server/audit.ts", () => ({ logToolCall: vi.fn() }));
vi.mock("../../open-sse/mcp-server/internalFetch.ts", () => ({ omniRouteFetch: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
});

it("returns the same indented JSON text from operations and search tools", async () => {
  const value = { rows: ["first", null] };
  vi.mocked(omniRouteFetch).mockResolvedValue(value);
  const metrics = await handleGetComboMetrics({ comboId: "test" });
  const search = await handleXSearch({ query: "test" });
  const expected = {
    content: [{ type: "text", text: '{\n  "rows": [\n    "first",\n    null\n  ]\n}' }],
  };
  expect(metrics).toEqual(expected);
  expect(search).toEqual(expected);
  expect(search.content).not.toBe(metrics.content);
  expect(logToolCall).toHaveBeenNthCalledWith(
    1,
    "omniroute_get_combo_metrics",
    { comboId: "test" },
    value,
    expect.any(Number),
    true
  );
  expect(logToolCall).toHaveBeenNthCalledWith(
    2,
    "omniroute_x_search",
    { query: "test" },
    value,
    expect.any(Number),
    true
  );
});

it("keeps serialization failures inside the handler error path", async () => {
  vi.mocked(omniRouteFetch).mockResolvedValue({
    toJSON() {
      throw new Error("serialization failed");
    },
  });
  expect(await handleXSearch({ query: "test" })).toEqual({
    content: [{ type: "text", text: "Error: serialization failed" }],
    isError: true,
  });
  expect(logToolCall).toHaveBeenLastCalledWith(
    "omniroute_x_search",
    { query: "test" },
    null,
    expect.any(Number),
    false,
    "serialization failed"
  );
});
