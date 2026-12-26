// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";

import Page from "@/app/(dashboard)/dashboard/agent-skills/page";
import messages from "@/i18n/messages/en.json";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows an empty catalog through the Agent Skills route and aborts its controller on unmount", async () => {
  const request = vi.fn<typeof fetch>(async () => Response.json({ skills: [] }));
  vi.stubGlobal("fetch", request);
  const { unmount } = render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <Page />
    </NextIntlClientProvider>
  );

  expect(await screen.findByText(messages.agentSkills.noSkillsFound)).toBeTruthy();
  const catalog = request.mock.calls.find(([url]) => url === "/api/agent-skills");
  const signal = catalog?.[1]?.signal;
  expect(signal?.aborted).toBe(false);
  unmount();
  expect(signal?.aborted).toBe(true);
});
