// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import DiversityScoreCard from "@/app/(dashboard)/dashboard/analytics/components/DiversityScoreCard";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/shared/components", () => ({
  Card: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/shared/components/Icon", () => ({ default: () => null }));
vi.mock("@/shared/components/Badge", () => ({ default: () => null }));
vi.mock("@omniroute/ui-kit/radial-meter", () => ({
  RadialMeter: ({ value }: { value: number }) => <output>{value}</output>,
}));
vi.mock("@omniroute/ui-kit/progress", () => ({
  Progress: ({ value }: { value: number }) => <progress max={100} value={value} />,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const report = { windowSize: 100, ttlMs: 60000 };

it("orders the four largest shares and rounds the score before choosing a risk label", async () => {
  const providers = {
    a: { share: 0.05 },
    b: { share: 0.25 },
    c: { share: 0.4 },
    d: { share: 0.1 },
    e: { share: 0.2 },
  };
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>().mockResolvedValue(Response.json({ ...report, score: 0.696, providers }))
  );
  render(<DiversityScoreCard />);
  expect(await screen.findByText("diversityHealthy")).toBeTruthy();
  expect(screen.getByText("70")).toBeTruthy();
  expect(screen.getAllByRole("progressbar").map((bar) => bar.getAttribute("value"))).toEqual([
    "40",
    "25",
    "20",
    "10",
  ]);
  expect(screen.queryByText("a")).toBeNull();
});

it("keeps the zero score and empty provider fallback", async () => {
  vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(Response.json(report)));
  render(<DiversityScoreCard />);
  expect(await screen.findByText("diversityNoData")).toBeTruthy();
  expect(screen.getByText("diversityRiskHigh")).toBeTruthy();
});

it("reports non-Error rejections without displaying a score", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockRejectedValue("offline"));
  render(<DiversityScoreCard />);
  await waitFor(() => expect(log).toHaveBeenCalledWith("offline"));
  expect(screen.queryByRole("heading")).toBeNull();
});
