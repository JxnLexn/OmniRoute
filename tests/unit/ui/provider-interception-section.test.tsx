import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ProviderInterceptionSection from "@/app/(dashboard)/dashboard/providers/[id]/components/ProviderInterceptionSection";

const notify = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("@/store/notificationStore", () => ({ useNotificationStore: () => notify }));
vi.mock("next-intl", () => {
  const translate = (key: string, values?: { error: string }) => values?.error ?? key;
  return { useTranslations: () => translate };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  notify.error.mockClear();
});

async function readSwitches() {
  render(<ProviderInterceptionSection providerId="example" />);
  const switches = await screen.findAllByRole("switch");
  return switches.map((element) => element.getAttribute("aria-checked"));
}

it.each([
  { data: null, expected: ["false", "false"] },
  { data: { interceptSearch: true, interceptFetch: 1 }, expected: ["true", "false"] },
  { data: { interceptSearch: "true", interceptFetch: true }, expected: ["false", "true"] },
])("accepts only literal true for each setting in $data", async ({ data, expected }) => {
  vi.stubGlobal("fetch", async () => Response.json(data));
  expect(await readSwitches()).toEqual(expected);
  expect(notify.error).not.toHaveBeenCalled();
});

it("reports a load failure and keeps both switches off", async () => {
  vi.stubGlobal("fetch", async () => new Response("", { status: 503 }));
  expect(await readSwitches()).toEqual(["false", "false"]);
  expect(notify.error).toHaveBeenCalledWith("HTTP 503");
});
