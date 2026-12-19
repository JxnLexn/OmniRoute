// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import ProviderUsdCostModal from "@/app/(dashboard)/dashboard/usage/components/ProviderLimits/ProviderUsdCostModal";

vi.mock("next-intl", () => {
  const translate = (key: string) => key;
  return { useTranslations: () => translate };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("requests costs only when open and scopes them to the selected connection", async () => {
  const fetchCosts = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ error: "account unavailable" }, { status: 404 }))
    .mockResolvedValueOnce(Response.json({ error: "provider unavailable" }, { status: 404 }));
  vi.stubGlobal("fetch", fetchCosts);
  const props = { providerLabel: "Example", accountLabel: "", onClose: vi.fn() };
  const connection = { id: "a+b/2", provider: "my provider" };
  const { rerender } = render(
    <ProviderUsdCostModal {...props} isOpen={false} connection={connection} />
  );
  expect(fetchCosts).not.toHaveBeenCalled();
  rerender(<ProviderUsdCostModal {...props} isOpen connection={connection} />);
  expect(await screen.findByText("account unavailable")).toBeTruthy();
  expect(screen.getByText("Example · a+b/2")).toBeTruthy();
  rerender(<ProviderUsdCostModal {...props} isOpen connection={{ provider: "my provider" }} />);
  expect(await screen.findByText("provider unavailable")).toBeTruthy();
  expect(fetchCosts.mock.calls).toEqual([
    ["/api/usage/provider-window-costs?provider=my+provider&connectionId=a%2Bb%2F2"],
    ["/api/usage/provider-window-costs?provider=my+provider"],
  ]);
});
