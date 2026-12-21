import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CompareView } from "@/app/(dashboard)/dashboard/compression/studio/CompareView";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => "en",
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each([false, true])(
  "displays the comparison and verification result with capped=%s",
  async (capped) => {
    const row = {
      engine: "example",
      meanSavingsPercent: 23.1,
      meanRetention: 0.91,
      totalCompressedTokens: 45,
    };
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ rows: [row] }))
      .mockResolvedValueOnce(Response.json({ original: "long", compressed: "short" }))
      .mockResolvedValueOnce(
        Response.json({
          results: [
            { id: row.engine, verdict: capped ? null : "same", skippedCapped: capped, usdCost: 0 },
          ],
          totalUsd: 0,
          capped,
        })
      );
    vi.stubGlobal("fetch", send);
    render(<CompareView text="long" />);
    fireEvent.click(screen.getByTestId("compare-load"));
    await screen.findByText("example");
    expect(screen.getByText("−23%")).toBeTruthy();
    expect(screen.getByText("91%")).toBeTruthy();
    fireEvent.change(screen.getByTestId("verify-model"), { target: { value: "judge" } });
    fireEvent.click(screen.getByTestId("verify-all"));
    await screen.findByText(capped ? "—(cap)" : "same");
    expect(send).toHaveBeenLastCalledWith(
      "/api/compression/compare/verify",
      expect.objectContaining({
        body: JSON.stringify({
          items: [{ id: row.engine, original: "long", compressed: "short" }],
          provider: "anthropic",
          judgeModel: "judge",
          costCapUsd: 0.1,
        }),
      })
    );
  }
);

it("keeps usable engines when another row lacks numeric metrics", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValueOnce(
      Response.json({
        rows: [
          { engine: "invalid", meanSavingsPercent: "unavailable" },
          { engine: "valid", meanSavingsPercent: 0, meanRetention: 1, totalCompressedTokens: 10 },
        ],
      })
    )
  );
  render(<CompareView text="input" />);
  fireEvent.click(screen.getByTestId("compare-load"));
  await screen.findByText("valid");
  expect(screen.getAllByTestId("compare-row")).toHaveLength(1);
});

it("preserves the empty string fallback for missing preview text", async () => {
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({
        rows: [
          { engine: "example", meanSavingsPercent: 0, meanRetention: 1, totalCompressedTokens: 3 },
        ],
      })
    )
    .mockResolvedValueOnce(Response.json({ original: "long", compressed: null }))
    .mockResolvedValueOnce(Response.json({ results: [], totalUsd: 0 }));
  vi.stubGlobal("fetch", send);
  render(<CompareView text="long" />);
  fireEvent.click(screen.getByTestId("compare-load"));
  fireEvent.change(await screen.findByTestId("verify-model"), { target: { value: "judge" } });
  fireEvent.click(screen.getByTestId("verify-all"));
  await screen.findByText("spent");
  expect(send.mock.calls[2]?.[1]?.body).toContain('"compressed":""');
});
