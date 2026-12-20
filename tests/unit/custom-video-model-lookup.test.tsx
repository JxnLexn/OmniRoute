// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { resolveVideoModelTarget } from "@/app/api/v1/_shared/videoModelResolution";

const { catalog } = vi.hoisted(() => ({ catalog: vi.fn() }));
vi.mock("@/lib/db/models", () => ({ getAllCustomModels: catalog }));
vi.mock("@/sse/services/auth", () => ({}));
vi.mock("@/app/api/v1/_shared/rateLimit", () => ({}));
vi.mock("@/sse/services/keyConnectionScope", () => ({}));

const missing = { provider: null, model: null, isCustomModel: false };
beforeEach(() => {
  catalog.mockReset();
});

it("resolves built-in prefixes and empty input without reading custom models", async () => {
  expect(await resolveVideoModelTarget("alibaba/clip")).toEqual({
    provider: "alibaba",
    model: "clip",
    isCustomModel: false,
  });
  expect(await resolveVideoModelTarget(undefined)).toEqual(missing);
  expect(catalog).not.toHaveBeenCalled();
});

it("skips malformed entries and keeps the first matching qualified video ID", async () => {
  catalog.mockResolvedValue({
    broken: null,
    custom: [
      null,
      {},
      { id: "team/clip", supportedEndpoints: "videos" },
      { id: "team/clip", supportedEndpoints: ["images", "videos"] },
    ],
    "custom/team": [{ id: "clip", supportedEndpoints: ["videos"] }],
  });
  expect(await resolveVideoModelTarget("custom/team/clip")).toEqual({
    provider: "custom",
    model: "team/clip",
    isCustomModel: true,
  });
});

it("requires a video endpoint on the matching provider", async () => {
  catalog.mockResolvedValue({
    custom: [{ id: "clip", supportedEndpoints: ["images"] }],
    other: [{ id: "clip", supportedEndpoints: ["videos"] }],
  });
  expect(await resolveVideoModelTarget("custom/clip")).toEqual(missing);
});

it("treats a failed custom registry read as a miss", async () => {
  catalog.mockRejectedValue(new Error("offline"));
  expect(await resolveVideoModelTarget("custom/clip")).toEqual(missing);
  expect(catalog).toHaveBeenCalledTimes(1);
});
