import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const stub =
  "data:text/javascript," +
  encodeURIComponent(`
 export const calls=[];
 export const pool=[{providerId:"DEGRADED",model:"p/model",allowedConnectionIds:["a","b"]}];
 export const prepareVirtualAutoComboInputs=async()=>pool;
 export const projectVirtualAutoCandidatesFromPrepared=async prepared=>prepared;
 export const isModelLocked=()=>false;
 export const parseModel=model=>({model});

 function unexpected(){throw Error("unexpected call")}
 export {unexpected as buildErrorBody, unexpected as getRawProviderConnections,unexpected as getExcludedConnectionIds};
 export function getCircuitBreaker(provider){
   calls.push("lookup:"+provider);
   let inspected=false;
   return {
     getStatus(){
       calls.push("status");
       if(provider==="broken") throw Error("status failed");
       inspected=true;
       return {state:provider};
     },
     canExecute(){
       calls.push("canExecute");
       if(!inspected) throw Error("wrong breaker or order");
       if(provider==="denied") throw Error("availability failed");
       return true;
     }
   }
 }
`);
const mocked = new Set([
  "@/shared/utils/circuitBreaker",
  "../../../src/shared/utils/circuitBreaker.ts",
  "@/lib/db/providers",
  "@/lib/db/autoCandidateOverrides",
  "@omniroute/open-sse/utils/error.ts",
  "@omniroute/open-sse/services/accountFallback.ts",
  "@omniroute/open-sse/services/model.ts",
  "@omniroute/open-sse/services/autoCombo/virtualFactory.ts",
  "@omniroute/open-sse/services/autoCombo/candidateProjection.ts",
]);
const hook = registerHooks({
  resolve(id, context, next) {
    if (mocked.has(id)) return { url: stub, shortCircuit: true };
    return next(id, context);
  },
});
test.after(() => hook.deregister());
const { calls, pool } = await import(stub);
const { getAutoComboCandidates } = await import("../../open-sse/handlers/autoComboCandidates.ts");
const { readBreakerStates, snapshotHealthFactor } =
  await import("../../open-sse/services/autoCombo/snapshotBreaker.ts");

test("live inspection checks availability once per provider and preserves DEGRADED", async () => {
  calls.length = 0;
  const { candidates } = await getAutoComboCandidates("auto", null, {
    loadConnectionStates: async () => [],
  });
  assert.deepEqual(calls, ["lookup:DEGRADED", "status", "canExecute"]);
  assert.deepEqual(
    candidates.map((c) => [c.breakerState, c.reachable]),
    [
      ["DEGRADED", true],
      ["DEGRADED", true],
    ]
  );
});

test("live breaker failures propagate", async () => {
  const inspect = () =>
    getAutoComboCandidates("auto", null, { loadConnectionStates: async () => [] });
  try {
    pool[0].providerId = "broken";
    await assert.rejects(inspect, /status failed/);
    pool[0].providerId = "denied";
    await assert.rejects(inspect, /availability failed/);
  } finally {
    pool[0].providerId = "DEGRADED";
  }
});

test("snapshot reads only status and stays neutral on DEGRADED or failed reads", () => {
  calls.length = 0;
  const providers = ["DEGRADED", "broken", "OPEN", "HALF_OPEN", "CLOSED"];
  const states = readBreakerStates(providers);
  assert.deepEqual(
    calls,
    providers.flatMap((p) => ["lookup:" + p, "status"])
  );
  assert.deepEqual([...states.keys()], ["OPEN", "HALF_OPEN", "CLOSED"]);
  assert.deepEqual(
    providers.map((p) => snapshotHealthFactor(states, p)),
    [0.5, 0.5, 0, 0.5, 1]
  );
});
