import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import MaintenancePage from "@/app/maintenance/page";
import OfflinePage from "@/app/offline/page";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function checkPage(page: string) {
  const main = screen.getByRole("main");
  expect(main.contains(screen.getByRole("img", { name: "Keak OmniRoute" }))).toBe(true);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(page + ".title");
  expect(main.contains(screen.getByText(page + ".description"))).toBe(true);
}

it("shows maintenance instructions and both destinations", () => {
  render(<MaintenancePage />);
  checkPage("maintenance");
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  expect(screen.getByRole("link", { name: "maintenance.systemStatus" }).getAttribute("href")).toBe(
    "/status"
  );
  expect(
    screen.getByRole("link", { name: "maintenance.healthDashboard" }).getAttribute("href")
  ).toBe("/dashboard/health");
});

it("announces connectivity changes while keeping retry and status actions available", () => {
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  render(<OfflinePage />);
  checkPage("offline");
  const live = screen.getByText("offline.offlineModeDetected").closest('[aria-live="polite"]');
  expect(live).not.toBeNull();
  online.mockReturnValue(true);
  act(() => {
    window.dispatchEvent(new Event("online"));
  });
  expect(live?.textContent).toContain("offline.connectionRestored");
  expect(screen.getByRole("button", { name: "offline.retryConnection" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "offline.openStatusPage" }).getAttribute("href")).toBe(
    "/status"
  );
});
