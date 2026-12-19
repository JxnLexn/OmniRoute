// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OmniSkillsList } from "@/app/(dashboard)/dashboard/omni-skills/components/OmniSkillsList";
import { OmniMarketplaceTab } from "@/app/(dashboard)/dashboard/omni-skills/components/OmniMarketplaceTab";
import { OmniExecutionsTab } from "@/app/(dashboard)/dashboard/omni-skills/components/OmniExecutionsTab";

afterEach(cleanup);

it("selects a skill by ID when its card is clicked", () => {
  const onSelectSkill = vi.fn();
  render(
    <OmniSkillsList
      skills={[
        {
          id: "s1",
          name: "Summarize",
          version: "1.0",
          description: "Shorten text",
          enabled: true,
          createdAt: "2026-01-01",
        },
      ]}
      skillsTotal={1}
      skillsPage={1}
      skillsTotalPages={1}
      popularDefaults={[]}
      searchTerm=""
      modeFilter="all"
      selectedSkillId={null}
      onSearchTermChange={vi.fn()}
      onModeFilterChange={vi.fn()}
      onApplyFilters={vi.fn()}
      onPagePrev={vi.fn()}
      onPageNext={vi.fn()}
      onSelectSkill={onSelectSkill}
      onSetMode={vi.fn()}
      onUninstall={vi.fn()}
    />
  );
  fireEvent.click(screen.getByRole("button", { name: /Summarize/ }));
  expect(onSelectSkill).toHaveBeenCalledWith("s1");
});

it("keeps marketplace queries separate when switching providers", () => {
  const tab = (skillsProvider: "skillsmp" | "skillssh") => (
    <OmniMarketplaceTab skillsProvider={skillsProvider} onRefreshSkills={vi.fn()} />
  );
  const { rerender } = render(tab("skillsmp"));
  const query = () => screen.getByRole<HTMLInputElement>("textbox");
  fireEvent.change(query(), { target: { value: "review" } });
  rerender(tab("skillssh"));
  expect(query().value).toBe("");
  rerender(tab("skillsmp"));
  expect(query().value).toBe("review");
});

it("shows the execution outcome and duration for a skill", () => {
  render(
    <OmniExecutionsTab
      executions={[
        {
          id: "e1",
          skillId: "s1",
          skillName: "Summarize",
          status: "success",
          duration: 17,
          createdAt: "2026-01-01",
        },
      ]}
      execPage={1}
      execTotalPages={1}
      execTotal={1}
      onPagePrev={vi.fn()}
      onPageNext={vi.fn()}
    />
  );
  expect(screen.getByRole("row", { name: /Summarize success 17ms/ })).toBeTruthy();
});
