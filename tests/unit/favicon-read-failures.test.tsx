// @vitest-environment node
import { readFile } from "node:fs/promises";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { GET } from "@/app/api/settings/favicon/route";
import { safeOutboundFetch } from "@/shared/network/safeOutboundFetch";
import { getSettings } from "@/lib/db/settings";

vi.mock("@/lib/db/settings", () => ({ getSettings: vi.fn() }));
vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));
vi.mock("@/shared/network/safeOutboundFetch", () => ({
  SAFE_OUTBOUND_FETCH_PRESETS: { validationRead: {} },
  safeOutboundFetch: vi.fn(),
}));

const url = "https://example.test/api/settings/favicon";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it("redirects to the default icon when the settings store rejects with an object", async () => {
  vi.mocked(getSettings).mockRejectedValueOnce({ reason: "settings unavailable" });
  const response = await GET(new NextRequest(url, { headers: { host: "example.test" } }));
  expect(response.status).toBe(307);
  expect(new URL(response.headers.get("location") ?? "").pathname).toMatch(/\/favicon\.svg$/);
  expect(readFile).not.toHaveBeenCalled();
});

it("returns a plain 404 when both settings and the local fallback fail without a host", async () => {
  vi.mocked(readFile).mockRejectedValueOnce("file unavailable");
  vi.mocked(getSettings).mockRejectedValueOnce({ reason: "settings unavailable" });
  const response = await GET(new NextRequest(url));
  expect(response.status).toBe(404);
  expect(await response.text()).toBe("Not found");
  expect(readFile).toHaveBeenCalledOnce();
});

it("serves the remote icon bytes with the upstream image type", async () => {
  vi.mocked(getSettings).mockResolvedValueOnce({
    customFaviconUrl: "https://example.test/icon.png",
  });
  const bytes = new Uint8Array([137, 80, 78, 71]);
  vi.mocked(safeOutboundFetch).mockResolvedValueOnce(
    new Response(bytes, { headers: { "content-type": "image/png" } })
  );
  const response = await GET(new NextRequest(url));
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("image/png");
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
});

it("redirects when the remote icon request rejects without an Error", async () => {
  vi.mocked(getSettings).mockResolvedValueOnce({
    customFaviconUrl: "https://example.test/icon.png",
  });
  vi.mocked(safeOutboundFetch).mockRejectedValueOnce("unavailable");
  const response = await GET(new NextRequest(url, { headers: { host: "example.test" } }));
  expect(response.status).toBe(307);
  expect(safeOutboundFetch).toHaveBeenCalledOnce();
});
