// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/oauth/[provider]/paste-credentials/route";

const mocks = vi.hoisted(() => ({ finalizeTokens: vi.fn(), persistOAuthConnection: vi.fn() }));
vi.mock("@/lib/oauth/providers", () => ({ finalizeTokens: mocks.finalizeTokens }));
vi.mock("@/lib/oauth/connectionPersistence", () => ({
  persistOAuthConnection: mocks.persistOAuthConnection,
}));
vi.mock("@/lib/oauth/pasteCredentials", () => ({ parsePastedCredentials: () => ({ tokens: {} }) }));
vi.mock("@/lib/api/requireManagementAuth", () => ({ requireManagementAuth: () => null }));
vi.mock(
  "@omniroute/open-sse/utils/error",
  () => import("@omniroute/open-sse/utils/errorSanitization")
);
beforeEach(() => {
  vi.clearAllMocks();
});

function submit() {
  return POST(
    new Request("https://example.org/api/oauth/sample/paste-credentials", {
      method: "POST",
      body: JSON.stringify({ blob: "fixture" }),
    }),
    { params: Promise.resolve({ provider: "sample" }) }
  );
}

it("forwards the opaque result unchanged and returns only public connection fields", async () => {
  const result = { internal: "private fixture" };
  const summary = { id: "sample", provider: "sample", email: null, displayName: "Example" };
  mocks.finalizeTokens.mockResolvedValueOnce(result);
  mocks.persistOAuthConnection.mockResolvedValueOnce({ ...summary, ...result });
  const response = await submit();
  expect(mocks.persistOAuthConnection.mock.lastCall?.[1]).toBe(result);
  expect(await response.json()).toEqual({ success: true, connection: summary });
});

it("skips persistence when finalization rejects without a message", async () => {
  mocks.finalizeTokens.mockRejectedValueOnce(null);
  const response = await submit();
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ success: false, error: "Failed to finalize tokens" });
  expect(mocks.persistOAuthConnection).not.toHaveBeenCalled();
});
