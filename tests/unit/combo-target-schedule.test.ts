import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { handleComboChat } from "../../open-sse/services/combo.ts";
import {
  createComboScheduleMatcher,
  type ComboTargetSchedule,
} from "../../open-sse/services/combo/targetSchedule.ts";
import { resetDbInstance } from "../../src/lib/db/core.ts";
import { normalizeComboModels } from "../../src/lib/combos/steps.ts";
import { createComboSchema, updateComboSchema } from "../../src/shared/validation/schemas/combo.ts";

const primary = "deepseek/deepseek-v4-flash";
const fallback = "openai/gpt-5.4";
const overnight = {
  timezone: "America/New_York",
  windows: [{ days: ["Sat"], start: "22:00", end: "03:30" }],
};
const scheduled = { model: primary, schedule: overnight };
const log = { info() {}, warn() {}, error() {}, debug() {} };

test.after(() => resetDbInstance());

async function route(
  t: TestContext,
  instant: string,
  strategy: string,
  models: unknown[],
  allCombos?: Parameters<typeof handleComboChat>[0]["allCombos"]
) {
  t.mock.method(Date, "now", () => Date.parse(instant));
  const calls: string[] = [];
  const response = await handleComboChat({
    body: { messages: [{ role: "user", content: "ping" }] },
    combo: {
      name: t.name,
      strategy,
      models,
      config: { maxRetries: 0, fallbackDelayMs: 0 },
    },
    allCombos,
    hiddenModelsByProvider: new Map(),
    log,
    isModelAvailable: async () => true,
    handleSingleModel: async (_body, model) => {
      calls.push(model);
      return Response.json({ choices: [{ message: { content: "ok" } }] });
    },
  });
  return { response, calls };
}

test("create and update preserve a validated target schedule through step normalization", () => {
  const created = createComboSchema.parse({ name: "scheduled", models: [scheduled] });
  const updated = updateComboSchema.parse({ models: [scheduled] });
  for (const models of [created.models, updated.models]) {
    assert.deepEqual(
      normalizeComboModels(models).map((step) => step.schedule),
      [overnight]
    );
  }
});

test("target schedules reject invalid time zones, weekdays, times and empty windows", () => {
  for (const schedule of [
    { ...overnight, timezone: "Invalid/Zone" },
    { ...overnight, windows: [] },
    { ...overnight, windows: [{ days: ["Funday"], start: "22:00", end: "03:30" }] },
    { ...overnight, windows: [{ days: ["Sat"], start: "22:00", end: "25:00" }] },
    { ...overnight, windows: [{ days: ["Sat"], start: "22:00", end: "22:00" }] },
  ]) {
    assert.equal(
      updateComboSchema.safeParse({ models: [{ model: primary, schedule }] }).success,
      false
    );
  }
});

for (const [label, instant, expected] of [
  ["before opening", "2026-03-08T02:59:59Z", fallback],
  ["at opening on Saturday", "2026-03-08T03:00:00Z", primary],
  ["after local midnight", "2026-03-08T05:00:00Z", primary],
  ["after the spring DST jump", "2026-03-08T07:29:59Z", primary],
  ["at closing on Sunday", "2026-03-08T07:30:00Z", fallback],
] as const) {
  test(`priority selects the eligible target ${label}`, async (t) => {
    const { response, calls } = await route(t, instant, "priority", [scheduled, fallback]);
    assert.equal(response.status, 200);
    assert.deepEqual(calls, [expected]);
  });
}

test("round-robin skips an inactive target inside a nested combo", async (t) => {
  const { response, calls } = await route(
    t,
    "2026-03-08T07:30:00Z",
    "round-robin",
    [{ kind: "combo-ref", comboName: "child" }, fallback],
    [{ name: "child", models: [scheduled] }]
  );
  assert.equal(response.status, 200);
  assert.deepEqual(calls, [fallback]);
});

test("a combo with every target outside its schedule returns 503 without dispatch", async (t) => {
  const { response, calls } = await route(t, "2026-03-08T07:30:00Z", "priority", [scheduled]);
  assert.deepEqual(calls, []);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, "combo_schedule_inactive");
});

test("daytime windows include the start and exclude the end in each target zone", () => {
  const schedule: ComboTargetSchedule = {
    timezone: "UTC",
    windows: [{ days: ["Mon"], start: "09:00", end: "10:00" }],
  };
  const atStart = createComboScheduleMatcher(Date.parse("2026-01-05T09:00:00Z"));
  assert.equal(atStart(undefined), true);
  assert.equal(atStart(schedule), true);
  assert.equal(atStart({ ...schedule, timezone: "Europe/Berlin" }), false);
  assert.equal(
    atStart({ ...schedule, windows: [{ days: ["Tue"], start: "09:00", end: "10:00" }] }),
    false
  );
  assert.equal(createComboScheduleMatcher(Date.parse("2026-01-05T10:00:00Z"))(schedule), false);
});

test("ICU hour 24 matches midnight and reuses the clock across windows in the same zone", (t) => {
  const format = t.mock.method(Intl.DateTimeFormat.prototype, "formatToParts", () => [
    { type: "weekday", value: "Sun" },
    { type: "hour", value: "24" },
    { type: "minute", value: "00" },
  ]);
  const matches = createComboScheduleMatcher(Date.parse("2026-01-04T00:00:00Z"));
  assert.equal(
    matches({ timezone: "UTC", windows: [{ days: ["Sat"], start: "23:00", end: "01:00" }] }),
    true
  );
  assert.equal(
    matches({ timezone: "UTC", windows: [{ days: ["Sun"], start: "00:00", end: "00:01" }] }),
    true
  );
  assert.equal(format.mock.callCount(), 1);
});

test("unreadable local clocks exclude scheduled targets while unscheduled ones stay eligible", (t) => {
  const schedule: ComboTargetSchedule = {
    timezone: "UTC",
    windows: [{ days: ["Mon"], start: "00:00", end: "24:00" }],
  };
  let parts: Intl.DateTimeFormatPart[] = [];
  t.mock.method(Intl.DateTimeFormat.prototype, "formatToParts", () => parts);
  for (const [hour, minute] of [
    ["09", "00"],
    ["??", "00"],
    ["09", "??"],
  ]) {
    parts = [
      { type: "hour", value: hour },
      { type: "minute", value: minute },
    ];
    if (hour === "??" || minute === "??") parts.push({ type: "weekday", value: "Mon" });
    const matches = createComboScheduleMatcher(Date.UTC(2026, 0, 5, 9));
    assert.equal(matches(schedule), false);
    assert.equal(matches(undefined), true);
  }
});
