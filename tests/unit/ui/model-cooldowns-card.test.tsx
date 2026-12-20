// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ModelCooldownsCard from "@/app/(dashboard)/dashboard/runtime/components/ModelCooldownsCard";

const notify = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock("@/store/notificationStore", () => ({ useNotificationStore: () => notify }));
vi.mock("next-intl", () => {
  const translate = (key: string) => key;
  return { useTranslations: () => translate };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const row = {
  provider: "demo",
  model: "chat",
  reason: "busy",
  remainingMs: 12000,
  unavailableSince: "2026-01-01T00:00:00Z",
};

it("reports the server error on load and falls back to the HTTP status on retry", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ error: "Unavailable" }, { status: 503 }))
      .mockResolvedValueOnce(Response.json({}, { status: 502 }))
  );
  render(<ModelCooldownsCard />);
  await screen.findByText("modelCooldownsEmpty");
  expect(notify.error).toHaveBeenCalledWith("Unavailable");
  fireEvent.click(screen.getByText("refresh"));
  await waitFor(() => expect(notify.error).toHaveBeenLastCalledWith("HTTP 502"));
});

it.each([
  [
    "modelCooldownsReactivate",
    { provider: row.provider, model: row.model },
    "modelCooldownReactivated",
  ],
  ["modelCooldownsReactivateAll", { all: true }, "modelCooldownsAllReactivated"],
] as const)(
  "retains rows when %s fails and reloads after success",
  async (label, body, success) => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ items: [row] }))
      .mockResolvedValueOnce(Response.json({ error: "Busy" }, { status: 409 }))
      .mockResolvedValueOnce(Response.json({ ok: true }))
      .mockResolvedValueOnce(Response.json({ items: [] }));
    vi.stubGlobal("fetch", request);
    render(<ModelCooldownsCard />);
    await screen.findByText("demo/chat");
    fireEvent.click(screen.getByText(label));
    await waitFor(() => expect(notify.error).toHaveBeenCalledWith("Busy"));
    expect(screen.getByText("demo/chat")).toBeTruthy();
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1][1]).toMatchObject({
      method: "DELETE",
      body: JSON.stringify(body),
    });
    fireEvent.click(screen.getByText(label));
    await screen.findByText("modelCooldownsEmpty");
    expect(notify.success).toHaveBeenCalledWith(success);
    expect(request).toHaveBeenCalledTimes(4);
  }
);
