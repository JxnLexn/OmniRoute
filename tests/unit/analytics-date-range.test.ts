import assert from "node:assert/strict";
import test from "node:test";

import { getRangeStartIso } from "../../src/lib/usage/analyticsDateRange";

test("analytics defaults the year-to-date boundary to UTC on a non-UTC server", (t) => {
  const previousTimeZone = process.env.TZ;
  process.env.TZ = "Asia/Tokyo";
  t.after(() => {
    if (previousTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimeZone;
  });
  assert.equal(Intl.DateTimeFormat().resolvedOptions().timeZone, "Asia/Tokyo");
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-01-02T12:00:00Z") });

  assert.equal(getRangeStartIso("ytd", "Asia/Tokyo"), "2025-12-31T15:00:00.000Z");
  assert.equal(getRangeStartIso("ytd", "UTC"), "2026-01-01T00:00:00.000Z");
  assert.equal(getRangeStartIso("ytd", null), "2026-01-01T00:00:00.000Z");
});

test("rolling analytics ranges preserve local time across the spring clock change", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2024-03-10T16:30:00Z") });
  assert.equal(getRangeStartIso("1d", "America/New_York"), "2024-03-09T17:30:00.000Z");
  assert.equal(getRangeStartIso("1d", null), "2024-03-09T16:30:00.000Z");
});

test("a rolling week includes the extra hour when daylight saving ends", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2024-11-04T17:30:00Z") });
  assert.equal(getRangeStartIso("7d", "America/New_York"), "2024-10-28T16:30:00.000Z");
});

test("rolling dates count leap day as a calendar day", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2024-03-01T10:15:00Z") });
  assert.equal(getRangeStartIso("1d", "UTC"), "2024-02-29T10:15:00.000Z");
  assert.equal(getRangeStartIso("365d", "UTC"), "2023-03-02T10:15:00.000Z");
});

test("unsupported ranges and inherited property names have no start date", () => {
  for (const range of ["", "2d", "YTD", "constructor", "toString"]) {
    assert.equal(getRangeStartIso(range, "UTC"), null, range);
  }
});
