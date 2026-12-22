/**
 * The desktop app's auto-update feed: electron-builder writes `build.publish` into the
 * app-update.yml of every installer, and electron-updater reads the GitHub releases of that
 * owner/repo. The repository moved to the cheaper-inference organization on 2026-10-21, so new
 * builds point there. Installs made before this change keep `diegosouzapw/OmniRoute` and still
 * update through GitHub's rename redirect, which only holds while no repository with the old
 * name exists again.
 */
import test from "node:test";
import assert from "node:assert/strict";

import pkg from "../../electron/package.json" with { type: "json" };

test("electron-builder publishes and auto-updates from cheaper-inference/OmniRoute", () => {
  assert.deepEqual(pkg.build.publish, {
    provider: "github",
    owner: "cheaper-inference",
    repo: "OmniRoute",
  });
});
