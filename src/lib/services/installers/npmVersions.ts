import fs from "node:fs";
import { runNpm } from "./utils";

const VERSION_CACHE_TTL_MS = 3_600_000;

export function createNpmVersions(packageName: string, getInstalledPkgPath: () => string) {
  let latestVersionCache: { value: string; expiresAt: number } | null = null;

  function getInstalledVersionSync(): string | null {
    try {
      const raw = fs.readFileSync(getInstalledPkgPath(), "utf8");
      const parsed = JSON.parse(raw) as { version?: string };
      return typeof parsed.version === "string" ? parsed.version : null;
    } catch {
      return null;
    }
  }

  async function getLatestVersion(): Promise<string | null> {
    if (latestVersionCache && latestVersionCache.expiresAt > Date.now()) {
      return latestVersionCache.value;
    }
    try {
      const { stdout } = await runNpm(["view", packageName, "version"], { timeoutMs: 30_000 });
      const version = stdout.trim();
      if (version) {
        latestVersionCache = { value: version, expiresAt: Date.now() + VERSION_CACHE_TTL_MS };
      }
      return version || null;
    } catch {
      return null;
    }
  }

  return {
    getLatestVersion,
    getInstalledVersionSync,
    invalidateLatest() {
      latestVersionCache = null;
    },
  };
}
