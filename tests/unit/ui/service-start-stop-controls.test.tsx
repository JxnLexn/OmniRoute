import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";

import messages from "../../../src/i18n/messages/en.json";
import { ServiceLifecycleButtons } from "../../../src/app/(dashboard)/dashboard/providers/services/components/ServiceLifecycleButtons";
import { OpencodeServerServiceTab } from "../../../src/app/(dashboard)/dashboard/providers/services/tabs/OpencodeServerServiceTab";

const service = vi.hoisted(() => ({ state: "stopped", installedVersion: "1.0" }));
vi.mock("../../../src/app/(dashboard)/dashboard/providers/services/hooks/useServiceStatus", () => ({
  useServiceStatus: () => ({ data: service, mutate: vi.fn() }),
}));
vi.mock(
  "../../../src/app/(dashboard)/dashboard/providers/services/components/ServiceStatusCard",
  () => ({
    ServiceStatusCard: () => null,
  })
);
vi.mock(
  "../../../src/app/(dashboard)/dashboard/providers/components/OpencodeServerSettingsCard",
  () => ({
    default: () => null,
  })
);
vi.mock("../../../src/shared/hooks/useLocalOnlyAccess", () => ({
  useLocalOnlyBlocked: () => false,
}));

const { start, starting, stop, restart, update } = messages.embeddedServices;
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("OpenCode offers only start and stop and displays failed start requests", async () => {
  service.state = "stopped";
  const request = vi.fn(async () =>
    Response.json({ error: { message: "Cannot start" } }, { status: 500 })
  );
  vi.stubGlobal("fetch", request);
  render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <OpencodeServerServiceTab />
    </NextIntlClientProvider>
  );
  expect(screen.getAllByRole("button")).toHaveLength(2);
  expect(button(stop).disabled).toBe(true);
  fireEvent.click(button(start));
  expect(button(starting).disabled).toBe(true);
  expect(request).toHaveBeenCalledWith("/api/services/opencode-server/start", { method: "POST" });
  await waitFor(() => expect(screen.getByText("Cannot start")).toBeTruthy());
  expect(button(start).disabled).toBe(false);
});

it("managed services keep restart and update and block all actions during startup", () => {
  service.state = "starting";
  const controls = () => (
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <ServiceLifecycleButtons name="cliproxy" />
    </NextIntlClientProvider>
  );
  const view = render(controls());
  for (const name of [start, stop, restart, update]) expect(button(name).disabled).toBe(true);
  service.state = "running";
  view.rerender(controls());
  expect(button(start).disabled).toBe(true);
  for (const name of [stop, restart, update]) expect(button(name).disabled).toBe(false);
});
