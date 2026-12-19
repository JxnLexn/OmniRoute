import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

import { runFusionPanelCall } from "../../../open-sse/utils/fusionPanelContext.ts";

test("session discard acquires the DB synchronously only for tracked non-panel attempts", async (t) => {
  const stub =
    "data:text/javascript," +
    encodeURIComponent(`
 export const calls=[];
 export const db={};
 export const failure={stage:null};
 export function getDbInstance(){
 calls.push("open");
 if(failure.stage==="open") throw new Error("not ready");
 return db;
 }
 export function discardAgentSessionMessageAttempt(...args){
 calls.push(args);
 if(failure.stage==="discard") throw "discard failed";
 }
 export const defaultLogger={debug(...args){calls.push(args)}};
 `);
  const mocks = new Set([
    "@/lib/db/core",
    "@/lib/db/agentSessionMessages",
    "./core",
    "./agentSessionMessages",
    "../../utils/logger.ts",
  ]);
  const hook = registerHooks({
    resolve(id, context, next) {
      if (context.parentURL?.endsWith("/sessionTurnAttempts.ts") && mocks.has(id))
        return { shortCircuit: true, url: stub };
      return next(id, context);
    },
  });
  t.after(() => hook.deregister());
  const { calls, db, failure } = await import(stub);
  const {
    discardSessionTurnAttempt: discard,
    sessionTurnRequestKey,
    sessionTurnAttemptSeq,
  } = await import("../../../open-sse/handlers/chatCore/sessionTurnAttempts.ts");
  const body = {},
    first = {},
    second = {};
  const key = sessionTurnRequestKey(body);
  const seq = sessionTurnAttemptSeq(first);
  const other = sessionTurnAttemptSeq(second);
  assert.notEqual(seq, other);
  discard(null, first);
  discard(body, undefined);
  discard({}, first);
  discard(body, {});
  runFusionPanelCall(() => discard(body, first));
  assert.deepEqual(calls, []);
  assert.equal(discard(body, second), undefined);
  discard(body, first);
  assert.deepEqual(calls, ["open", [db, key, other], "open", [db, key, seq]]);
  calls.length = 0;
  failure.stage = "open";
  discard(body, first);
  failure.stage = "discard";
  discard(body, second);
  assert.deepEqual(calls, [
    "open",
    ["AGENT_SESSION", "session turn discard failed", { error: "not ready" }],
    "open",
    [db, key, other],
    ["AGENT_SESSION", "session turn discard failed", { error: "discard failed" }],
  ]);
});
