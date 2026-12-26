import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";
import ModelsTab from "@/app/(dashboard)/dashboard/api-manager/[id]/access/tabs/ModelsTab";
import { createInitialFormState } from "@/app/(dashboard)/dashboard/api-manager/[id]/access/useApiKeyAccessForm";
import en from "@/i18n/messages/en.json";

vi.mock("next-intl", async (importOriginal) => await importOriginal());
afterEach(cleanup);

it("labels provider and model removals separately and sends the original selection", () => {
  const toggleModel = vi.fn();
  const formState = {
    ...createInitialFormState(null),
    allowAll: false,
    selectedModels: ["example/*", "other/chat"],
  };
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <ModelsTab
        formState={formState}
        allModels={[]}
        modelsByProvider={[]}
        modelsLoaded
        searchModel=""
        onSearchChange={vi.fn()}
        setAllowAll={vi.fn()}
        setSelectedModels={vi.fn()}
        toggleModel={toggleModel}
        selectAllModels={vi.fn()}
        deselectAllModels={vi.fn()}
        blockClaudeCodeFamily={vi.fn()}
        setCatalogScope={vi.fn()}
        setDisableNonPublicModels={vi.fn()}
        setForcedModel={vi.fn()}
      />
    </NextIntlClientProvider>
  );
  for (const label of ["example", "other/chat"]) {
    const button = screen.getByRole("button", { name: "Remove " + label });
    expect(button.className).toContain("hover:text-error");
    expect(button.className).toContain("h-4");
    expect(button.className).toContain("w-4");
    fireEvent.click(button);
  }
  expect(toggleModel.mock.calls).toEqual([["example/*"], ["other/chat"]]);
});
