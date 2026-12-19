// @vitest-environment node
import { expect, it, vi } from "vitest";
import { POST } from "@/app/api/codex/connect/[token]/route";

const claim = vi.hoisted(() => vi.fn());
vi.mock("@/lib/oauth/deviceFlowTickets", () => ({ claimDeviceFlowTicket: claim }));
vi.mock("@/lib/oauth/providers", () => ({}));
vi.mock("@/lib/oauth/connectionPersistence", () => ({}));
vi.mock("@omniroute/open-sse/utils/error", () => ({}));

it.each(["{", "null", "[]", "{}"])(
  "rejects invalid completion input %s before claiming a ticket",
  async (body) => {
    const request = new Request("https://example.org/api/codex/connect/sample", {
      method: "POST",
      body,
    });
    const response = await POST(request, { params: Promise.resolve({ token: "sample" }) });
    expect(response.status).toBe(400);
    expect(claim).not.toHaveBeenCalled();
    if (body === "{") {
      expect(await response.json()).toEqual({ success: false, error: "Invalid JSON body" });
    } else {
      expect(await response.json()).toMatchObject({
        error: { message: expect.any(String), details: expect.any(Array) },
      });
    }
  }
);
