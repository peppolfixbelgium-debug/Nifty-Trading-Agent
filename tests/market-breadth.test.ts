import test from "node:test";
import assert from "node:assert/strict";
import {dailyChange,marketBreadth,freshnessLabel} from "../src/lib/market-breadth.js";
import type {ScanResult} from "../src/lib/types.js";
const row=(changePct:number|null, action:ScanResult["action"]="WATCH")=>({changePct,action} as ScanResult);
test("breadth separates missing data from flat prices",()=>{
 assert.deepEqual(marketBreadth([row(1),row(-1),row(0),row(null),row(2,"ERROR"),row(NaN)]),{advances:1,declines:1,unchanged:1,unavailable:3,total:6,observed:3});
 assert.equal(dailyChange(row(1,"INSUFFICIENT_DATA")),null);
});
test("snapshot age is explicit and invalid values are not fresh",()=>{
 assert.equal(freshnessLabel("2026-12-08T10:00:00Z",true,Date.parse("2026-12-08T10:05:00Z")),"Cached snapshot · 5 min old");
 assert.equal(freshnessLabel("invalid",false),"Snapshot age unknown");
});
