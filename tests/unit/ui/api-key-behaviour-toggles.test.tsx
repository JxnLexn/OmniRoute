// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";
import messages from "@/i18n/messages/en.json";
import BehaviourTab from "@/app/(dashboard)/dashboard/api-manager/[id]/access/tabs/BehaviourTab";
import { createInitialFormState } from "@/app/(dashboard)/dashboard/api-manager/[id]/access/useApiKeyAccessForm";
import KeyPolicyBehaviourTab from "@/app/(dashboard)/dashboard/api-manager/components/KeyPolicyBehaviourTab";
import { createDefaultPolicyEditorFormState } from "@/app/(dashboard)/dashboard/api-manager/keyTemplatePolicyUtils";

const updateState = vi.fn();
const policy = createDefaultPolicyEditorFormState();
vi.mock("@/app/(dashboard)/dashboard/api-manager/components/KeyPolicyEditorContext", () => ({
  useKeyPolicyEditor: () => ({
    t: (key: keyof typeof messages.apiManager) => messages.apiManager[key],
    formState: policy,
    updateState,
    allKeyGroups: [],
    allConnections: [],
    allCombos: [],
  }),
}));

afterEach(cleanup);

const fields = [
  ["noLog", "noLogPayloadPrivacy"],
  ["autoResolve", "autoResolve"],
  ["allowUsageCommand", "localUsageCommand"],
] as const;

it("uses the current access values and the matching setters", () => {
  const state = createInitialFormState(null);
  const setters = { noLog: vi.fn(), autoResolve: vi.fn(), allowUsageCommand: vi.fn() };
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <BehaviourTab
        formState={state}
        setNoLog={setters.noLog}
        setAutoResolve={setters.autoResolve}
        setAllowUsageCommand={setters.allowUsageCommand}
        setStreamDefaultMode={vi.fn()}
        setCompressionEnabled={vi.fn()}
        setCompressionEngines={vi.fn()}
        setChaosModeEnabled={vi.fn()}
        setBypassProviderQuotaPolicyEnabled={vi.fn()}
      />
    </NextIntlClientProvider>
  );
  expect(
    screen.getByText("Disable request/response payload persistence for this API key.")
  ).toBeTruthy();
  for (const [field, label] of fields) {
    const control = screen.getByRole("switch", { name: messages.apiManager[label] });
    expect(control.getAttribute("aria-checked")).toBe(String(state[field]));
    fireEvent.click(control);
    expect(setters[field]).toHaveBeenCalledWith(!state[field]);
  }
});

it("applies each policy toggle to the latest state without changing other fields", () => {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <KeyPolicyBehaviourTab />
    </NextIntlClientProvider>
  );
  expect(screen.getByText(messages.apiManager.templateNoLogDesc)).toBeTruthy();
  for (const [field, label] of fields) {
    const control = screen.getByRole("switch", { name: messages.apiManager[label] });
    expect(control.getAttribute("aria-checked")).toBe(String(policy[field]));
    fireEvent.click(control);
    const latest = { ...policy, [field]: !policy[field] };
    expect(updateState.mock.lastCall?.[0](latest)).toEqual(policy);
  }
});
