import {test} from "node:test";
import assert from "node:assert/strict";
import {appendActivity, decodeActivity, recordActivity, ACTIVITY_LIMIT} from "../src/lib/research-activity.js";
import type {ScanResponse} from "../src/lib/types.js";
test("activity reports actual coverage rather than simulated success", () => {
  const response = {results:[{action:"WATCH"},{action:"ERROR"}],warnings:[],cached:true} as unknown as ScanResponse;
  const event = recordActivity(response,"manual","2026-12-08T03:00:00Z");
  assert.equal(event.status,"degraded"); assert.equal(event.usable,1); assert.equal(event.total,2); assert.equal(event.cached,true);
  assert.equal(recordActivity(null,"navigation").status,"failed");
});
test("local history is bounded and rejects corrupt or inconsistent records", () => {
  const event = recordActivity(null,"manual");
  const history = appendActivity(Array.from({length:40},()=>event),event);
  assert.equal(history.length,ACTIVITY_LIMIT);
  assert.deepEqual(decodeActivity(JSON.stringify([event,{...event,usable:1},null])),[event]);
  assert.deepEqual(decodeActivity("bad json"),[]);
});


test("records actual source dates and degrades incomplete or mixed-date results",()=>{
 const response={market:{regime:"BULLISH",sourceSessionDate:"2026-12-07",vixSourceSessionDate:"2026-12-07"},results:[{action:"WATCH",sourceSessionDate:"2026-12-06"}],warnings:[],cached:false} as unknown as ScanResponse;
 const event=recordActivity(response,"manual");
 assert.equal(event.status,"degraded");assert.equal(event.sourceDate,"2026-12-07");assert.equal(event.sourceAlignment,"MIXED");
 assert.deepEqual(decodeActivity(JSON.stringify([event])),[event]);
 response.results[0]!.sourceSessionDate="2026-12-07";assert.equal(recordActivity(response,"manual").status,"complete");
 response.results[0]!.sourceSessionDate=null;assert.equal(recordActivity(response,"manual").sourceAlignment,"INCOMPLETE");
});
