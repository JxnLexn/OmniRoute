import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useProviderOptions } from "../../src/app/(dashboard)/dashboard/translator/hooks/useProviderOptions";

const { translate } = vi.hoisted(() => ({ translate: (key: string) => key }));
vi.mock("next-intl", () => ({ useTranslations: () => translate }));
vi.mock("@/shared/constants/providers", () => ({
  AI_PROVIDERS: { first: { name: "Alpha" }, second: { name: "Beta" } },
  OPENAI_COMPATIBLE_PREFIX: "openai-compatible-",
  ANTHROPIC_COMPATIBLE_PREFIX: "anthropic-compatible-",
  CLAUDE_CODE_COMPATIBLE_PREFIX: "anthropic-compatible-cc-",
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("deduplicates active IDs and keeps the compatible node prefix separate from its ID", async () => {
  const id = "openai-compatible-custom";
  vi.stubGlobal("fetch", async (url: string) =>
    url === "/api/provider-nodes"
      ? Response.json({ nodes: [{ id, name: "Gateway", prefix: "gw" }] })
      : Response.json({
          connections: [
            { provider: id },
            { provider: "first", isActive: true },
            { provider: id },
            { provider: "second", isActive: false },
          ],
        })
  );
  const { result } = renderHook(() => useProviderOptions(id));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.hasConnections).toBe(true);
  expect(result.current.provider).toBe(id);
  expect(result.current.providerOptions).toEqual([
    { value: "first", label: "Alpha" },
    { value: id, label: "Gateway", modelPrefix: "gw" },
  ]);
});

it("selects the first catalog option when all connections are inactive", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({ connections: [{ provider: "second", isActive: false }] })
  );
  const { result } = renderHook(() => useProviderOptions("missing"));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.hasConnections).toBe(false);
  expect(result.current.provider).toBe("first");
  expect(result.current.providerOptions).toEqual([
    { value: "first", label: "Alpha" },
    { value: "second", label: "Beta" },
  ]);
});

it("preserves an existing catalog selection when the connection request fails", async () => {
  vi.stubGlobal("fetch", async () => {
    throw new Error("offline");
  });
  const { result } = renderHook(() => useProviderOptions("second"));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.hasConnections).toBeNull();
  expect(result.current.provider).toBe("second");
});
