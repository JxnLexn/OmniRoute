// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  runBackupScheduleTick,
  startBackupScheduleJob,
  stopBackupScheduleJob,
} from "@/lib/jobs/backupScheduleJob";

const { command, resolveDataDir } = vi.hoisted(() => ({
  command: vi.fn<() => Promise<number>>(),
  resolveDataDir: vi.fn<() => string>(),
}));
vi.mock("../../bin/cli/commands/backup.mjs", () => ({ runBackupCommand: command }));
vi.mock("../../bin/cli/data-dir.mjs", () => ({ resolveDataDir }));

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "backup-tick-"));
  resolveDataDir.mockReturnValue(dir);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  stopBackupScheduleJob();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  command.mockReset();
  rmSync(dir, { recursive: true });
});

it.each([new Error("offline"), "offline"])(
  "records %s without repeating the backup in the same minute",
  async (reason) => {
    const path = join(dir, "backup-schedule.json");
    writeFileSync(path, JSON.stringify({ enabled: true, cron: "* * * * *" }));
    const now = new Date("2026-01-02T03:04:00Z");
    command.mockRejectedValueOnce(reason);
    expect(await runBackupScheduleTick(now)).toBe(true);
    expect(JSON.parse(readFileSync(path, "utf8"))).toMatchObject({
      lastError: "offline",
      lastRunAt: now.toISOString(),
    });
    expect(await runBackupScheduleTick(now)).toBe(false);
    expect(command).toHaveBeenCalledOnce();
  }
);

it("reports a rejected timer tick without starting a backup", async () => {
  vi.useFakeTimers();
  vi.stubEnv("OMNIROUTE_BACKUP_SCHEDULE_JOB_INTERVAL_MS", "5000");
  resolveDataDir.mockImplementationOnce(() => {
    throw new Error("unavailable");
  });
  startBackupScheduleJob();
  await vi.advanceTimersByTimeAsync(5000);
  expect(console.error).toHaveBeenCalledWith(
    "[BackupSchedule] Tick failed:",
    expect.objectContaining({ message: "unavailable" })
  );
  expect(command).not.toHaveBeenCalled();
});
