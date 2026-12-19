// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import EvalsTab from "@/app/(dashboard)/dashboard/usage/components/EvalsTab";

const { report } = vi.hoisted(() => ({ report: vi.fn() }));
vi.mock("@/store/notificationStore", () => ({ useNotificationStore: () => ({ error: report }) }));
vi.mock("@/shared/hooks/useConfirmDialog", () => ({
  useConfirmDialog: () => ({ requestConfirm: async () => true, confirmDialog: null }),
}));
vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => (key: string, values?: { reason?: string }) =>
    values?.reason ? key + " " + values.reason : key,
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  report.mockClear();
});

const suite = {
  id: "draft",
  name: "Draft",
  source: "custom",
  cases: [
    {
      id: "first",
      name: "First",
      input: { messages: [{ role: "user", content: "Hello" }] },
      expected: { strategy: "contains", value: "Hi" },
    },
  ],
};
it.each([
  {
    action: "runEval",
    method: "POST",
    failure: { message: "offline" },
    reason: "offline",
    title: "notifyEvalTitle",
  },
  {
    action: "delete",
    method: "DELETE",
    failure: null,
    reason: "notAvailableSymbol",
    title: "suiteBuilderDeleteFailed",
  },
  {
    action: "edit",
    method: "PUT",
    failure: new Error("save failed"),
    reason: "save failed",
    title: "suiteBuilderSaveFailed",
  },
])(
  "reports the translated reason and title for $action failures",
  async ({ action, method, failure, reason, title }) => {
    const request = vi.fn(async (_url: string, options?: RequestInit) => {
      if (options?.method === method) throw failure;
      return Response.json({ suites: [suite] });
    });
    vi.stubGlobal("fetch", request);
    render(<EvalsTab />);
    fireEvent.click(await screen.findByText(action));
    if (action === "edit") fireEvent.click(await screen.findByText("save"));
    await waitFor(() =>
      expect(report).toHaveBeenCalledWith("notifyEvalRunFailedWithReason " + reason, title)
    );
    expect(report).toHaveBeenCalledTimes(1);
  }
);
