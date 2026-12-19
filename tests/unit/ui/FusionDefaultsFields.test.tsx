// @vitest-environment jsdom
import React, { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import FusionDefaultsFields from "@/app/(dashboard)/dashboard/settings/components/FusionDefaultsFields";
import { comboRuntimeConfigSchema } from "@/shared/validation/schemas/combo";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => "en",
}));
afterEach(cleanup);

const initial = {
  strategy: "fusion",
  judgeModel: "demo/judge",
  fusionTuning: { minPanel: 2, maxPanel: 8, stragglerGraceMs: 600, panelHardTimeoutMs: 12000 },
};

function Harness() {
  const [defaults, setDefaults] = useState(() => comboRuntimeConfigSchema.parse(initial));
  return (
    <>
      <FusionDefaultsFields comboDefaults={defaults} setComboDefaults={setDefaults} />
      <output data-testid="saved">{JSON.stringify(defaults)}</output>
    </>
  );
}

function saved() {
  return comboRuntimeConfigSchema.parse(JSON.parse(screen.getByTestId("saved").textContent!));
}

it("keeps a zero grace period and preserves the hidden panel cap when the quorum changes", () => {
  render(<Harness />);
  fireEvent.change(screen.getByLabelText("Straggler Grace (ms)"), { target: { value: "0" } });
  fireEvent.change(screen.getByLabelText("Min Panel"), { target: { value: "3" } });
  expect(saved()).toEqual({
    ...initial,
    fusionTuning: { ...initial.fusionTuning, minPanel: 3, stragglerGraceMs: 0 },
  });
});

it("clears the judge override without clearing tuning", () => {
  render(<Harness />);
  fireEvent.change(screen.getByLabelText("Judge Model"), { target: { value: "" } });
  expect(saved().judgeModel).toBeUndefined();
  expect(saved().fusionTuning).toEqual(initial.fusionTuning);
});
