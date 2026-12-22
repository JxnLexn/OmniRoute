import { useState } from "react";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { ConnectionRowConnection } from "@/app/(dashboard)/dashboard/providers/[id]/components/connectionRowTypes";
import { useProviderQuotaVisibility } from "@/app/(dashboard)/dashboard/providers/[id]/hooks/useProviderQuotaVisibility";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function mountVisibility() {
  const initial = [
    { id: "first", quotaVisible: true },
    { id: "second", quotaVisible: true },
  ];
  const notify = { error: vi.fn() };
  const { result } = renderHook(() => {
    const [rows, setRows] = useState<ConnectionRowConnection[]>(initial);
    const save = useProviderQuotaVisibility(setRows, notify, (key) => key);
    return { rows, save };
  });
  return { result, initial, notify };
}

it("updates only the selected quota row after the server confirms the change", async () => {
  const response = Promise.withResolvers<Response>();
  const request = vi.fn(() => response.promise);
  vi.stubGlobal("fetch", request);
  const { result, initial, notify } = mountVisibility();
  const saving = result.current.save("second", false);
  expect(request).toHaveBeenCalledWith("/api/providers/second", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ quotaVisible: false }),
  });
  expect(result.current.rows).toBe(initial);
  await act(async () => {
    response.resolve(new Response(null, { status: 204 }));
    await saving;
  });
  expect(result.current.rows[0]).toBe(initial[0]);
  expect(result.current.rows[1]).toEqual({ id: "second", quotaVisible: false });
  expect(initial[1].quotaVisible).toBe(true);
  expect(notify.error).not.toHaveBeenCalled();
});

it("retains the previous rows and notifies the operator on a rejected update", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 503 })));
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { result, initial, notify } = mountVisibility();
  await act(async () => result.current.save("first", false));
  expect(result.current.rows).toBe(initial);
  expect(result.current.rows[0].quotaVisible).toBe(true);
  expect(notify.error).toHaveBeenCalledWith("Failed to update Provider Quota visibility");
});
