// @vitest-environment node
import { afterEach, expect, test, vi } from "vitest";
import { GET, POST } from "@/app/api/usage/glm-reset-card/route";
import { listGlmResetCards, consumeGlmResetCard } from "@/lib/usage/glmResetCards";

vi.mock("@/lib/api/requireManagementAuth", () => ({ requireManagementAuth: async () => null }));
vi.mock("@/lib/usage/glmResetCards", () => ({
  GlmResetCardError: class extends Error {},
  listGlmResetCards: vi.fn(),
  consumeGlmResetCard: vi.fn(),
}));

const url = "http://localhost/api/usage/glm-reset-card";
const post = (body: string) => POST(new Request(url, { method: "POST", body }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

test.each(["{", "null", '{"connectionId":"first","idempotencyKey":1}'])(
  "rejects %s before consuming a card",
  async (body) => {
    const response = await post(body);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "invalid_request_body" });
    expect(consumeGlmResetCard).not.toHaveBeenCalled();
  }
);

test("unexpected errors from either operation use the generic failure response", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(listGlmResetCards).mockRejectedValueOnce(new Error("internal"));
  vi.mocked(consumeGlmResetCard).mockRejectedValueOnce({
    status: 409,
    code: "internal",
    message: "internal",
  });
  const list = await GET(new Request(url + "?connectionId=first"));
  const consume = await post(JSON.stringify({ connectionId: "first", idempotencyKey: "test" }));
  for (const response of [list, consume]) {
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      ok: false,
      code: "glm_reset_card_failed",
      error: "GLM reset-card request failed.",
    });
  }
});
