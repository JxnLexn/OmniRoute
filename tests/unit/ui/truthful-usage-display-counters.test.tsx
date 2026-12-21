import { expect, it } from "vitest";

import { formatUsageCounter } from "@/shared/utils/usageDisplay";

const label = (key: string) => "[" + key + "]";

it.each([-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, undefined])(
  "displays an unknown counter for %s even with reported evidence",
  (value) => {
    expect(formatUsageCounter(value, { source: "reported" }, label)).toBe("[unknown]");
  }
);

it("omits the method separator for estimates without a method", () => {
  expect(formatUsageCounter(7, { source: "estimated" }, label)).toBe("7 ([estimated])");
  expect(formatUsageCounter(7, { source: "estimated", method: "" }, label)).toBe("7 ([estimated])");
});

it("only shows a method for estimates and distinguishes unrecognized sources from unknown values", () => {
  const method = "chars/4";
  expect(formatUsageCounter(7, { source: "reported", method }, label)).toBe("7 ([reported])");
  expect(formatUsageCounter(7, { source: "legacy", method }, label)).toBe("7 ([unknownSource])");
  expect(formatUsageCounter(7, { source: "unknown", method }, label)).toBe("[unknown]");
});
