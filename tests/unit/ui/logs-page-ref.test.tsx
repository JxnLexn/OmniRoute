// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import type { RequestLoggerV2Handle } from "@/shared/components/RequestLoggerV2";
import LogsPage from "@/app/(dashboard)/dashboard/logs/page";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("correlationId=trace"),
}));
const refs = vi.hoisted(() => new Set<unknown>());
vi.mock("@/shared/components", async () => {
  const { forwardRef, useImperativeHandle } = await import("react");
  return {
    RequestLoggerV2: forwardRef<RequestLoggerV2Handle, { initialCorrelationId: string }>(
      ({ initialCorrelationId }, ref) => {
        useImperativeHandle(ref, () => {
          refs.add(ref);
          return { openDetail: vi.fn(), getSortedLogs: () => [] };
        }, [ref]);
        return <div data-testid="logger">{initialCorrelationId}</div>;
      }
    ),
    ConfirmModal: ({ isOpen, onConfirm }: { isOpen: boolean; onConfirm: () => void }) =>
      isOpen ? <button onClick={onConfirm}>Confirm</button> : null,
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  refs.clear();
});

it("keeps the logger until confirmation and reattaches the same ref after cleanup", async () => {
  const request = vi.fn().mockResolvedValue(Response.json({ deleted: 1 }));
  vi.stubGlobal("fetch", request);
  const { unmount } = render(<LogsPage />);
  const original = screen.getByTestId("logger");
  fireEvent.click(screen.getByRole("button", { name: /clean history|cleanHistoryButton/i }));
  expect(screen.getByTestId("logger")).toBe(original);
  expect(request).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Confirm"));
  await waitFor(() => expect(screen.getByTestId("logger")).not.toBe(original));
  expect(screen.getByTestId("logger").textContent).toBe("trace");
  expect(request).toHaveBeenCalledWith("/api/settings/purge-request-history", { method: "POST" });
  expect(refs.size).toBe(1);
  const [ref] = refs;
  expect(ref).toMatchObject({ current: { openDetail: expect.any(Function) } });
  unmount();
  expect(ref).toMatchObject({ current: null });
});
