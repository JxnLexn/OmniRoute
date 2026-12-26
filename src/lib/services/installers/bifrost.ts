import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "@/lib/db/core";
import { upsertVersionManagerTool } from "@/lib/db/versionManager";
import { createNpmVersions } from "./npmVersions";
import { runNpm, InstallError } from "./utils";

export const BIFROST_PACKAGE = "@maximhq/bifrost";
export const BIFROST_DEFAULT_PORT = 8080;
export const BIFROST_INSTALL_DIR = path.join(DATA_DIR, "services", "bifrost");

export interface InstallResult {
  installedVersion: string;
  installPath: string;
  durationMs: number;
}

export interface SpawnArgs {
  command: string;
  args: string[];
  env: NodeJS.ProcessEnv;
  cwd: string;
}

const versions = createNpmVersions(BIFROST_PACKAGE, getInstalledPkgPath);

// Resolve the install dir lazily from the *current* DATA_DIR so a runtime
// DATA_DIR override (operator env change, or a test's tmp-dir isolation) is
// honored — the module-level BIFROST_INSTALL_DIR const is frozen at import.
export function getBifrostInstallDir(): string {
  return process.env.DATA_DIR
    ? path.join(process.env.DATA_DIR, "services", "bifrost")
    : BIFROST_INSTALL_DIR;
}

/**
 * Cache used only by the embedded Bifrost child.
 *
 * The container's HOME may intentionally point at an unmounted/unwritable
 * location. Keeping Bifrost's lazy Go transport download beside its npm host
 * package makes the entire embedded service live under OmniRoute's existing
 * writable DATA_DIR mount without requiring another bind mount.
 */
export function getBifrostCacheDir(): string {
  return path.join(getBifrostInstallDir(), ".cache");
}

function getInstalledPkgPath(): string {
  return path.join(getBifrostInstallDir(), "node_modules", "@maximhq", "bifrost", "package.json");
}

function getBinPath(): string {
  return path.join(getBifrostInstallDir(), "node_modules", "@maximhq", "bifrost", "bin.js");
}

export async function getInstalledVersion(): Promise<string | null> {
  return versions.getInstalledVersionSync();
}

export const getLatestVersion = versions.getLatestVersion;

export async function install(version = "latest"): Promise<InstallResult> {
  const startMs = Date.now();
  const installDir = getBifrostInstallDir();

  // Create install dir + minimal package.json (idempotent)
  fs.mkdirSync(installDir, { recursive: true });
  const hostPkgPath = path.join(installDir, "package.json");
  if (!fs.existsSync(hostPkgPath)) {
    fs.writeFileSync(
      hostPkgPath,
      JSON.stringify(
        { name: "omniroute-bifrost-host", version: "0.0.0", private: true, dependencies: {} },
        null,
        2
      ),
      "utf8"
    );
  }

  await runNpm(
    ["install", `${BIFROST_PACKAGE}@${version}`, "--omit=dev", "--no-audit", "--no-fund"],
    // `--prefix` via `prefix` (→ npm_config_prefix env) so paths with spaces survive Windows shell
    { cwd: installDir, prefix: installDir }
  );

  const installedVersion = await getInstalledVersion();
  if (!installedVersion) {
    throw new InstallError(
      "Could not read installed version from node_modules/@maximhq/bifrost/package.json",
      "Bifrost is installed, but its version could not be read.",
      500
    );
  }

  await upsertVersionManagerTool({
    tool: "bifrost",
    installedVersion,
    binaryPath: getBinPath(),
    status: "stopped",
    port: BIFROST_DEFAULT_PORT,
  });

  // Invalidate cache so next getLatestVersion() re-fetches
  versions.invalidateLatest();

  return {
    installedVersion,
    installPath: installDir,
    durationMs: Date.now() - startMs,
  };
}

export async function update(): Promise<InstallResult> {
  return install("latest");
}

/**
 * Bifrost's own bin.js validates BIFROST_TRANSPORT_VERSION against
 * /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/ or the literal "latest" - it does
 * NOT accept a bare semver string like "1.6.3". versions.getInstalledVersionSync()
 * reads the raw "version" field straight out of package.json, which is
 * always bare semver (npm/package.json convention never includes the "v"
 * prefix), so passing it through unmodified made every embedded Bifrost
 * instance fail on startup with "Invalid transport version format".
 *
 * Normalize here, at the call site that owns the env var, so both
 * bifrost.ts and the upstream @maximhq/bifrost package can stay exactly as
 * they are otherwise designed to be used.
 */
export function formatTransportVersion(version: string | null): string {
  if (!version || version === "latest") return version ?? "latest";
  return version.startsWith("v") ? version : `v${version}`;
}

export function resolveSpawnArgs(port: number): SpawnArgs {
  const installDir = getBifrostInstallDir();
  const binPath = getBinPath();
  // Pin transport version to the installed npm version for reproducibility (spec §2b)
  const transportVersion = formatTransportVersion(versions.getInstalledVersionSync());

  return {
    command: process.execPath,
    args: [
      binPath,
      "-port",
      String(port),
      "-host",
      "127.0.0.1",
      "-app-dir",
      installDir,
      "-log-level",
      "warn",
    ],
    env: {
      ...process.env,
      BIFROST_TRANSPORT_VERSION: transportVersion,
      XDG_CACHE_HOME: getBifrostCacheDir(),
    },
    cwd: installDir,
  };
}
