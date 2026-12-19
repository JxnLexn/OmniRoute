import { beforeEach, expect, it, vi } from "vitest";

import { POST } from "@/app/api/services/mux/update/route";

const mocks = vi.hoisted(() => ({
  installed: vi.fn(),
  latest: vi.fn(),
  update: vi.fn(),
  supervisor: vi.fn(),
  stop: vi.fn(),
  start: vi.fn(),
  init: vi.fn(),
}));

vi.mock("@/lib/services/registry", () => ({ getSupervisor: mocks.supervisor }));
vi.mock("@/app/api/services/mux/_lib", () => ({ getOrInitSupervisor: mocks.init }));
vi.mock("@/lib/services/installers/mux", () => ({
  getInstalledVersion: mocks.installed,
  getLatestVersion: mocks.latest,
  update: mocks.update,
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.installed.mockResolvedValue("1.0");
  mocks.latest.mockResolvedValue("2.0");
  mocks.update.mockResolvedValue({ installedVersion: "2.1" });
  mocks.supervisor.mockReturnValue({ getStatus: () => ({ state: "running" }), stop: mocks.stop });
  mocks.init.mockResolvedValue({ start: mocks.start });
  mocks.start.mockResolvedValue(undefined);
});

it("skips installation and supervisor access when versions match", async () => {
  mocks.latest.mockResolvedValue("1.0");
  expect(await (await POST()).json()).toEqual({
    updated: false,
    installedVersion: "1.0",
    latestVersion: "1.0",
  });
  expect(mocks.supervisor).not.toHaveBeenCalled();
  expect(mocks.update).not.toHaveBeenCalled();
});

it("stops a running service and restarts it with the fresh supervisor", async () => {
  expect(await (await POST()).json()).toEqual({
    updated: true,
    oldVersion: "1.0",
    newVersion: "2.1",
  });
  expect(mocks.supervisor).toHaveBeenCalledWith("mux");
  expect(mocks.stop).toHaveBeenCalledBefore(mocks.update);
  expect(mocks.update).toHaveBeenCalledBefore(mocks.init);
  expect(mocks.start).toHaveBeenCalledOnce();
});

it("updates without starting a service when both versions are unknown", async () => {
  mocks.installed.mockResolvedValue(null);
  mocks.latest.mockResolvedValue(null);
  mocks.supervisor.mockReturnValue(null);
  expect(await (await POST()).json()).toEqual({
    updated: true,
    oldVersion: null,
    newVersion: "2.1",
  });
  expect(mocks.init).not.toHaveBeenCalled();
});

it("returns an error without restarting when installation fails", async () => {
  mocks.update.mockRejectedValue(new Error("Update failed"));
  expect((await POST()).status).toBe(500);
  expect(mocks.init).not.toHaveBeenCalled();
});

it("reports a completed update even if the restart rejects", async () => {
  mocks.start.mockRejectedValue(new Error("Restart failed"));
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    expect((await (await POST()).json()).updated).toBe(true);
    expect(warn).toHaveBeenCalledWith(
      "[Services] Could not restart mux after update:",
      "Restart failed"
    );
  } finally {
    warn.mockRestore();
  }
});
