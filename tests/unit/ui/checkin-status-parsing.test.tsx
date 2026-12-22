// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";
import DailyCreditCheckIn from "@/app/(dashboard)/dashboard/quota/DailyCreditCheckIn";
import messages from "@/i18n/messages/en.json";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function show(response: Response) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(response));
  return render(
    <NextIntlClientProvider locale="en" messages={{ usage: messages.usage }}>
      <DailyCreditCheckIn />
    </NextIntlClientProvider>
  );
}

const active = { enabled: true, outcomes: {} };

it.each([
  null,
  { "codebuddy-cn": active, qoder: { enabled: "false", outcomes: {} } },
  { "codebuddy-cn": active, qoder: { enabled: true, outcomes: null } },
  { "codebuddy-cn": active, qoder: { enabled: true, outcomes: "unknown" } },
])("hides both controls for an incomplete settings response %j", async (body) => {
  const view = show(Response.json(body));
  expect((await view.findByRole("alert")).textContent).toBe(messages.usage.dailyCheckInLoadError);
  expect(view.queryByRole("switch")).toBeNull();
});

it.each([401, 403, 503])("shows the appropriate loading error for HTTP %i", async (status) => {
  const view = show(new Response(null, { status }));
  expect((await view.findByRole("alert")).textContent).toBe(
    status === 503 ? messages.usage.dailyCheckInLoadError : messages.usage.dailyCheckInSignIn
  );
  expect(view.queryByRole("status")).toBeNull();
});

it("summarizes nonzero outcomes in display order and reports an empty provider separately", async () => {
  const view = show(
    Response.json({
      "codebuddy-cn": active,
      qoder: { enabled: true, outcomes: { pending: 3, failed: 0, claimed: 2 } },
    })
  );
  await view.findByText(messages.usage.dailyCheckInNoAttempts);
  expect(view.getByText("Collected: 2 · Awaiting result: 3")).toBeDefined();
});
