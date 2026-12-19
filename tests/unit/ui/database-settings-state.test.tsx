// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import SystemStorageTab from "@/app/(dashboard)/dashboard/settings/components/SystemStorageTab";
import { DEFAULT_DATABASE_SETTINGS, type DatabaseSettings } from "@/types/databaseSettings";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("saves the edited aggregation with the other writable sections and reloads server values", async () => {
  const settings: DatabaseSettings = {
    ...DEFAULT_DATABASE_SETTINGS,
    aggregation: { enabled: false, rawDataRetentionDays: 13, granularity: "weekly" },
    location: { databasePath: "test", dataDir: "data", walSizeBytes: 0, schemaVersion: 1 },
    stats: {
      databaseSizeBytes: 0,
      pageCount: 0,
      freelistCount: 0,
      lastVacuumAt: null,
      lastOptimizationAt: null,
      integrityCheck: null,
      lastIntegrityCheckAt: null,
      autoVacuumDrift: null,
      lastReclaimedPages: null,
    },
  };
  const patches: unknown[] = [];
  let loads = 0;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) !== "/api/settings/database") return Response.json({});
    if (init?.method === "PATCH") {
      patches.push(JSON.parse(String(init.body)));
      return Response.json({});
    }
    loads++;
    return Response.json(settings);
  });
  render(<SystemStorageTab />);
  const toggle = await screen.findByRole("checkbox", {
    name: "Enable Data Aggregation",
    checked: false,
  });
  fireEvent.click(toggle);
  fireEvent.click(screen.getByRole("button", { name: "Save Aggregation Settings" }));
  await waitFor(() => expect(loads).toBe(2));
  expect(patches).toEqual([
    { ...DEFAULT_DATABASE_SETTINGS, aggregation: { ...settings.aggregation, enabled: true } },
  ]);
  expect(
    await screen.findByRole("checkbox", { name: "Enable Data Aggregation", checked: false })
  ).toBeTruthy();
});
