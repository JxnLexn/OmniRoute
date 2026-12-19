// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import OpencodeServerSettingsCard from "@/app/(dashboard)/dashboard/providers/components/OpencodeServerSettingsCard";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each(["ftp://example.org", "invalid"])("rejects %s without saving", async (value) => {
  const request = vi.fn(async () => Response.json({}));
  vi.stubGlobal("fetch", request);
  render(<OpencodeServerSettingsCard />);
  const input = await screen.findByPlaceholderText("http://127.0.0.1:4096");
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
  expect(await screen.findByText("invalidUrl")).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
});

it.each(["http://example.org", "https://example.org", ""])(
  "preserves the optional URL %s",
  async (value) => {
    const request = vi.fn(async () => Response.json({}));
    vi.stubGlobal("fetch", request);
    render(<OpencodeServerSettingsCard />);
    const input = await screen.findByPlaceholderText("http://127.0.0.1:4096");
    fireEvent.change(input, { target: { value: " " + value + " " } });
    fireEvent.blur(input);
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        "/api/settings",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ opencode_server_url: value }),
        })
      )
    );
  }
);
