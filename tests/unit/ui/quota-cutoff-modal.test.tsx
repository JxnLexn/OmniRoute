// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import QuotaCutoffModal from "@/app/(dashboard)/dashboard/usage/components/ProviderLimits/QuotaCutoffModal";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => "en",
}));
afterEach(cleanup);

it.each([
  {
    action: /^(Save|save)$/,
    reason: { message: "limit rejected" },
    message: "limit rejected",
    patch: { session: 12 },
  },
  {
    action: /^(Reset all|quotaCutoffsResetAll)$/,
    reason: null,
    message: "Failed to save",
    patch: null,
  },
])(
  "keeps the draft and allows retry after $message",
  async ({ action, reason, message, patch }) => {
    const onSave = vi.fn().mockRejectedValueOnce(reason).mockResolvedValueOnce(undefined);
    const onClose = vi.fn();
    render(
      <QuotaCutoffModal
        isOpen
        connectionId="test"
        connectionName="Test"
        provider="codex"
        windows={[{ key: "session", displayName: "Session" }]}
        current={{ session: 5 }}
        providerDefaults={{ session: 2 }}
        globalDefaultPercent={2}
        onSave={onSave}
        onClose={onClose}
      />
    );
    const field = screen.getByLabelText("Session") as HTMLInputElement;
    fireEvent.input(field, { target: { value: "12" } });
    const button = screen.getByRole("button", { name: action });
    fireEvent.click(button);
    expect(await screen.findByText(message)).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(field.value).toBe("12");
    expect(onSave).toHaveBeenNthCalledWith(1, patch);
    fireEvent.click(button);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenNthCalledWith(2, patch);
  }
);
