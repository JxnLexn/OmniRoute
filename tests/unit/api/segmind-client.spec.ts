import { afterEach, expect, it, vi } from "vitest";

import { saveCallLog } from "@/lib/usageDb";
import { segmindRequest } from "../../../open-sse/utils/segmindClient.ts";

vi.mock("@/lib/usageDb", () => ({ saveCallLog: vi.fn(async () => {}) }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it.each([
  { failure: new Error("offline"), detail: "offline" },
  { failure: { message: "unavailable" }, detail: "unavailable" },
  { failure: "timeout", detail: "timeout" },
  { failure: null, detail: "null" },
])("reports the Segmind fetch failure for $detail", async ({ failure, detail }) => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(failure));
  const result = await segmindRequest({
    baseUrl: "https://example.invalid",
    model: "test",
    token: "",
    upstreamBody: {},
    callLogPath: "/test",
    provider: "segmind",
    scope: "IMAGE",
  });
  expect(result).toEqual({ ok: false, status: 502, error: "Image provider error: " + detail });
  expect(saveCallLog).toHaveBeenCalledWith(expect.objectContaining({ status: 502, error: detail }));
});
