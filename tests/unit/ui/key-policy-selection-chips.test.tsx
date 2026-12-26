import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";
import KeyPolicyCombosTab from "@/app/(dashboard)/dashboard/api-manager/components/KeyPolicyCombosTab";
import KeyPolicyConnectionsTab from "@/app/(dashboard)/dashboard/api-manager/components/KeyPolicyConnectionsTab";
import KeyPolicyLimitsTab from "@/app/(dashboard)/dashboard/api-manager/components/KeyPolicyLimitsTab";
import { createDefaultPolicyEditorFormState } from "@/app/(dashboard)/dashboard/api-manager/keyTemplatePolicyUtils";
import en from "@/i18n/messages/en.json";

const { useEditor } = vi.hoisted(() => ({ useEditor: vi.fn() }));
vi.mock("@/app/(dashboard)/dashboard/api-manager/components/KeyPolicyEditorContext", () => ({
  useKeyPolicyEditor: useEditor,
}));
vi.mock("next-intl", async (importOriginal) => await importOriginal());
afterEach(cleanup);

it("removes only the chosen chip and prunes a removed connection from preferred connections", () => {
  const formState = {
    ...createDefaultPolicyEditorFormState(),
    allowAllCombos: false,
    allowAllConnections: false,
    selectedCombos: ["combo", "keep"],
    selectedConnections: ["connection-id", "keep"],
    selectedPreferredConnections: ["connection-id", "keep"],
    allowedQuotas: ["pool", "keep"],
  };
  const updateState = vi.fn();
  const t = (key: string, values?: { name?: string }) =>
    key === "removeSelection" ? "Remove " + values?.name : key;
  useEditor.mockReturnValue({
    t,
    tc: t,
    formState,
    updateState,
    allCombos: [],
    allQuotaPools: [],
    allConnections: [{ id: "connection-id", name: "Primary", provider: "example" }],
    newOverrideChannel: "",
    newOverrideConnId: "",
  });
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <KeyPolicyCombosTab />
      <KeyPolicyConnectionsTab />
      <KeyPolicyLimitsTab />
    </NextIntlClientProvider>
  );
  for (const [name, changes] of [
    ["combo", { selectedCombos: ["keep"] }],
    ["connection-id", { selectedConnections: ["keep"], selectedPreferredConnections: ["keep"] }],
    ["pool", { allowedQuotas: ["keep"] }],
  ] as const) {
    const button = screen.getByRole("button", { name: "Remove " + name });
    expect(button.getAttribute("type")).toBe("button");
    expect(button.parentElement?.textContent).toContain(
      name === "connection-id" ? "Primary (connecti)" : name
    );
    updateState.mockClear();
    fireEvent.click(button);
    expect(updateState).toHaveBeenCalledTimes(1);
    expect(updateState.mock.calls[0][0](formState)).toEqual({ ...formState, ...changes });
  }
});
