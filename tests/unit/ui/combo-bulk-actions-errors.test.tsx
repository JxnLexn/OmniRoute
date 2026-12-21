import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useComboBulkActions } from "@/app/(dashboard)/dashboard/combos/useComboBulkActions";

const notify = vi.hoisted(() => ({ warning: vi.fn(), success: vi.fn() }));
vi.mock("@/store/notificationStore", () => ({ useNotificationStore: () => notify }));
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, args?: { message?: string }) => args?.message ?? key,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const combos = [
  { id: "child", name: "Child" },
  { id: "parent", name: "Parent" },
];
async function run(response: Response) {
  const send = vi
    .fn()
    .mockResolvedValueOnce(response)
    .mockResolvedValueOnce(new Response())
    .mockResolvedValueOnce(new Response());
  vi.stubGlobal("fetch", send);
  const { result } = renderHook(() =>
    useComboBulkActions(
      combos,
      async () => true,
      async () => undefined
    )
  );
  act(() => result.current.toggleAll());
  await act(async () => {
    await result.current.run({ kind: "delete" });
  });
  return { send, selection: [...result.current.selection] };
}

it.each(["{", "null", '{"error":"COMBO_009"}', '{"error":{"code":["COMBO_009"]}}'])(
  "keeps the failed selection without retrying malformed response %s",
  async (body) => {
    const { send, selection } = await run(new Response(body, { status: 409 }));
    expect(send).toHaveBeenCalledTimes(2);
    expect(selection).toEqual(["child"]);
    expect(notify.warning).toHaveBeenCalledOnce();
  }
);

it("retries a referenced child after its parent is deleted", async () => {
  const { send, selection } = await run(
    Response.json({ error: { code: "COMBO_009" } }, { status: 409 })
  );
  expect(send).toHaveBeenCalledTimes(3);
  expect(send).toHaveBeenLastCalledWith("/api/combos/child?preserveReferences=true", {
    method: "DELETE",
  });
  expect(selection).toEqual([]);
  expect(notify.success).toHaveBeenCalledOnce();
});
