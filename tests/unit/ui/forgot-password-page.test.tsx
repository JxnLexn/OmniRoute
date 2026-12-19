// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import ForgotPasswordPage from "@/app/forgot-password/page";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function installBridge(isElectron: boolean, getDataDir: () => Promise<string>) {
  const bridge: Pick<Window["electronAPI"], "isElectron" | "getDataDir"> = {
    isElectron,
    getDataDir,
  };
  vi.stubGlobal("electronAPI", bridge);
}
it("replaces the desktop folder hint with the directory from the bridge", async () => {
  installBridge(true, async () => "/example/data");
  render(<ForgotPasswordPage />);
  expect(await screen.findByText("/example/data")).toBeTruthy();
  expect(screen.queryByText(/checkAppDataFolder/)).toBeNull();
});
it("keeps the desktop hint when the directory lookup rejects", async () => {
  const getDataDir = vi.fn().mockRejectedValue(new Error("unavailable"));
  installBridge(true, getDataDir);
  await act(async () => {
    render(<ForgotPasswordPage />);
  });
  expect(getDataDir).toHaveBeenCalledOnce();
  expect(screen.getByText(/checkAppDataFolder/)).toBeTruthy();
});
it("shows browser instructions without looking up a directory outside Electron", () => {
  const getDataDir = vi.fn();
  installBridge(false, getDataDir);
  render(<ForgotPasswordPage />);
  expect(screen.getByText("methodCliTitle")).toBeTruthy();
  expect(getDataDir).not.toHaveBeenCalled();
});
