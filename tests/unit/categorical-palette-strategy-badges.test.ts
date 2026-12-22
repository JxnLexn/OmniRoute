import assert from "node:assert/strict";
import test from "node:test";

import {
  strategyBadgeTone,
  strategyColorVar,
} from "../../src/app/(dashboard)/dashboard/combos/strategyPalette.ts";
import {
  INTERNAL_ROUTING_STRATEGY_VALUES,
  ROUTING_STRATEGY_VALUES,
} from "../../src/shared/constants/routingStrategies.ts";

test("combo list badges match the live diagram color for public and internal strategies", () => {
  for (const strategy of [...ROUTING_STRATEGY_VALUES, ...INTERNAL_ROUTING_STRATEGY_VALUES]) {
    const tone = strategyBadgeTone(strategy);
    assert.ok(tone, strategy);
    assert.equal(strategyColorVar(strategy), `var(--color-${tone})`, strategy);
  }
});

test("unknown and missing strategies leave the badge tone unset", () => {
  for (const strategy of [undefined, null, "", "unknown-strategy"]) {
    assert.equal(strategyBadgeTone(strategy), undefined);
  }
});
