import { test } from "node:test";
import assert from "node:assert/strict";
import { canPreserveScan, decodeScanSnapshot, MAX_SNAPSHOT_AGE, validScanResponse } from "../src/lib/scan-snapshot.js";
import type { ScanResponse } from "../src/lib/types.js";
const now=Date.parse("2026-12-09T10:00:00Z");
const fixture: ScanResponse = {
 generatedAt:new Date(now).toISOString(),cached:false,dataSource:"Test fixture",
 market:{ticker:"^NSEI",lastPrice:25000,changePct:1,sma50:24000,sma200:23000,regime:"BULLISH",vix:14,vixLabel:"NORMAL"},
 params:{capitalInr:100000,requestedRiskInr:1000,effectiveRiskInr:1000,maxPositionPct:10,maxRiskPct:1},
 results:[{symbol:"RELIANCE.NS",name:"Reliance",action:"WATCH",reason:"Fixture",lastPrice:100,changePct:1,sma20:98,sma50:95,sma200:90,rsi14:55,atr14:2,relativeVolume:1,trigger:null,stop:null,target:null,riskReward:null,quantity:0,positionValueInr:0,riskBudgetInr:0}],warnings:[]
};
test("stored usable snapshot retains exact risk assumptions and expires after seven days",()=>{
 assert.equal(validScanResponse(fixture),true);
 assert.deepEqual(decodeScanSnapshot(JSON.stringify(fixture),now),fixture);
 assert.deepEqual(decodeScanSnapshot(JSON.stringify(fixture),now+MAX_SNAPSHOT_AGE),fixture);
 assert.equal(decodeScanSnapshot(JSON.stringify(fixture),now+MAX_SNAPSHOT_AGE+1),null);
 assert.equal(decodeScanSnapshot(JSON.stringify(fixture),now-360000),null);
});
test("reject malformed stored responses before rendering",()=>{
 for(const bad of [{...fixture,market:null},{...fixture,results:[{...fixture.results[0],action:"UNKNOWN"}]},{...fixture,results:[{...fixture.results[0],quantity:-1}]},{...fixture,results:[...fixture.results,...fixture.results]},{...fixture,params:{capitalInr:1000}},{...fixture,warnings:[{}]}]){
  assert.equal(validScanResponse(bad),false);assert.equal(decodeScanSnapshot(JSON.stringify(bad),now),null);
 }
 assert.equal(decodeScanSnapshot("invalid",now),null);
});
test("failed or context-free responses cannot replace a usable saved snapshot",()=>{
 for(const snapshot of [{...fixture,results:[]},{...fixture,results:[{...fixture.results[0],action:"ERROR" as const}]},{...fixture,market:{...fixture.market,regime:"UNAVAILABLE" as const}}]){
  assert.equal(canPreserveScan(snapshot),false);assert.equal(decodeScanSnapshot(JSON.stringify(snapshot),now),null);
 }
});

test("legacy snapshots stay readable while source dates are validated and retained",()=>{
 const withDates={...fixture,market:{...fixture.market,sourceSessionDate:"2026-12-08",vixSourceSessionDate:null},results:[{...fixture.results[0]!,sourceSessionDate:"2026-12-07"}]};
 assert.deepEqual(decodeScanSnapshot(JSON.stringify(withDates),now),withDates);
 for(const sourceSessionDate of ["2026-11-31","2026-12-8",42,{bad:true}]){
  assert.equal(validScanResponse({...withDates,results:[{...withDates.results[0],sourceSessionDate}]}),false);
 }
});
