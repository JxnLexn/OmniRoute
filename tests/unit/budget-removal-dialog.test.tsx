// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";
import GroupRulesTab from "../../src/app/(dashboard)/dashboard/costs/budget-rules/GroupRulesTab";
import { RemoveModal } from "../../src/app/(dashboard)/dashboard/costs/budget-rules/PeopleControls";
import messages from "../../src/i18n/messages/en.json";

const write = vi.hoisted(() => ({ pending: false, error: "", run: vi.fn() }));
vi.mock("../../src/app/(dashboard)/dashboard/costs/budget-rules/useBudgetRules", () => ({
  useGroupRules: () => ({
    rules: [
      { id: "rule-1", groupName: "Support", kind: "pooled", period: "daily", memberCount: 2 },
    ],
    groups: [],
  }),
  useWrite: () => write,
}));

afterEach(cleanup);

function localized(children: React.ReactNode) {
  return (
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      {children}
    </NextIntlClientProvider>
  );
}

it("asks about the named group before starting the delete", async () => {
  render(localized(<GroupRulesTab />));
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText("People in Support will no longer get this budget.")).toBeTruthy();
  expect(write.run).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("button", { name: "Delete rule" }));
  expect(write.run).toHaveBeenCalledTimes(1);
});

it("keeps the personal removal error visible and prevents cancellation while pending", async () => {
  const onClose = vi.fn();
  const onConfirm = vi.fn();
  const modal = (pending: boolean) =>
    localized(
      <RemoveModal
        count={2}
        pending={pending}
        error="forbidden"
        onClose={onClose}
        onConfirm={onConfirm}
      />
    );
  const view = render(modal(true));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByRole("alert").textContent).toBe(messages.budgetRules.errorforbidden);
  const cancel = dialog.getByRole("button", { name: "Cancel" });
  fireEvent.click(cancel);
  expect(onClose).not.toHaveBeenCalled();
  view.rerender(modal(false));
  fireEvent.click(cancel);
  expect(onClose).toHaveBeenCalledOnce();
  expect(onConfirm).not.toHaveBeenCalled();
});
