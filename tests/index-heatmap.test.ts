import {test} from "node:test";
import assert from "node:assert/strict";
import {parseIndexHeatmap,HEATMAP_SCOPES} from "../src/lib/index-heatmap.js";
test("index constituent normalization excludes aggregate and duplicates, preserves missing and zero",()=>{
 const rows=parseIndexHeatmap({data:[{symbol:"NIFTY 50",pChange:1},{symbol:"ABC",pChange:0},{symbol:"ABC",pChange:2},{symbol:"DEF",pChange:null},{symbol:"XYZ",pChange:-2}]},"NIFTY 50");
 assert.deepEqual(rows.map(r=>[r.symbol,r.change]),[["ABC",0],["DEF",null],["XYZ",-2]]);
 assert.equal(new Set(HEATMAP_SCOPES).size,17);
 assert.throws(()=>parseIndexHeatmap({},"NIFTY 50"));
});
import {joinListingCoverage} from "../src/lib/index-heatmap.js";
test("all-listing coverage retains instruments without a quote and preserves zero",()=>{
 assert.deepEqual(joinListingCoverage([{symbol:"A",name:"A"},{symbol:"B",name:"B"}],[{symbol:"A",name:"A",change:0,volume:2}]).map(r=>r.change),[0,null]);
});


import {heatmapCoverage,heatmapRows,validHeatmapSnapshot} from "../src/lib/index-heatmap.js";
import {createHeatmapLoader} from "../src/lib/index-heatmap-handler.js";
const master={rows:[{symbol:"ABC",name:"Alpha Company",exchange:"NSE" as const,series:"EQ"},{symbol:"DEF",name:"Delta Company",exchange:"NSE" as const,series:"EQ"}],at:Date.parse("2026-12-09T08:00:00Z"),stale:false};
const payload={data:[{symbol:"ABC",pChange:0,totalTradedVolume:12}],timestamp:"09-Dec-2026 15:30:00"};
test("coverage counts quoted and unchanged separately from unquoted catalogue rows",()=>{
 const rows=joinListingCoverage(master.rows,parseIndexHeatmap(payload,"NIFTY TOTAL MARKET"));
 assert.deepEqual(heatmapCoverage(rows),{total:2,quoted:1,up:0,down:0,flat:1,missing:1});
 assert.deepEqual(heatmapRows(rows," alpha ","flat","change").map(r=>r.symbol),["ABC"]);
 assert.deepEqual(heatmapRows(rows,"","missing","losers").map(r=>r.symbol),["DEF"]);
 assert.deepEqual(heatmapRows(rows,"","all","losers").map(r=>r.symbol),["ABC","DEF"]);
});
test("ALL NSE quote failure shows directory-only, throttles retries and recovers",async()=>{
 let time=master.at,calls=0,fail=true;
 const loader=createHeatmapLoader(async()=>{calls++;return fail?new Response("",{status:503}):Response.json(payload)},async()=>master,()=>time);
 const degraded=await loader("ALL NSE");
 assert.equal(degraded.quoteStatus,"unavailable");assert.equal(degraded.sourceTime,null);
 assert.equal(heatmapCoverage(degraded.rows).missing,2);assert.ok(validHeatmapSnapshot(degraded,"ALL NSE"));
 const initialCalls=calls;await loader("ALL NSE");assert.equal(calls,initialCalls);
 time+=31_000;fail=false;
 const fresh=await loader("ALL NSE");assert.equal(fresh.quoteStatus,"available");assert.equal(fresh.catalogueAt,new Date(master.at).toISOString());
 assert.ok(validHeatmapSnapshot(fresh,"ALL NSE"));
 time+=121_000;fail=true;
 const stale=await loader("ALL NSE");assert.equal(stale.stale,true);assert.equal(stale.retrievedAt,fresh.retrievedAt);assert.deepEqual(stale.rows,fresh.rows);
});
test("index requests coalesce and reject unusable first snapshots without a catalogue",async()=>{
 let calls=0;
 const loader=createHeatmapLoader(async()=>{calls++;return Response.json(payload)},async()=>master,()=>master.at);
 const [a,b]=await Promise.all([loader("NIFTY 50"),loader("NIFTY 50")]);
 assert.equal(calls,1);assert.deepEqual(a,b);assert.equal(a.catalogueAt,null);
 const empty=createHeatmapLoader(async()=>Response.json({data:[{symbol:"ABC",pChange:null}]}),async()=>master,()=>master.at);
 await assert.rejects(empty("NIFTY 50"));
});
test("snapshot validation rejects wrong scope, duplicates and fake available quotes",async()=>{
 const loader=createHeatmapLoader(async()=>Response.json(payload),async()=>master,()=>master.at);
 const data=await loader("ALL NSE");
 assert.equal(validHeatmapSnapshot(data,"NIFTY 50"),false);
 assert.equal(validHeatmapSnapshot({...data,rows:[...data.rows,data.rows[0]]},"ALL NSE"),false);
 assert.equal(validHeatmapSnapshot({...data,quoteStatus:"unavailable"},"ALL NSE"),false);
});

import {cashReportDates,cashReportUrl,parseCashHeatmap} from "../src/lib/cash-heatmap.js";
const cashHeader="SYMBOL, SERIES, DATE1, PREV_CLOSE, CLOSE_PRICE, TTL_TRD_QNTY\n";
const cashCsv=cashHeader+"ABC, EQ, 09-Dec-2026, 100, 105, 50\nDEF, EQ, 09-Dec-2026, 100, 100, 20\n";
test("cash report dates are based on IST and avoid a pre-close report",()=>{
 assert.equal(cashReportDates(Date.parse("2026-12-09T09:59:00Z"))[0],"2026-12-08");
 assert.equal(cashReportDates(Date.parse("2026-12-09T10:00:00Z"))[0],"2026-12-09");
 assert.equal(cashReportDates(Date.parse("2026-12-09T21:00:00Z"))[0],"2026-12-09");
 assert.match(cashReportUrl("2026-12-09"),/sec_bhavdata_full_09122026.csv$/);
});
test("cash report requires exact symbol, series, session and valid traded prices",()=>{
 const rows=parseCashHeatmap(cashCsv+"ABC, BE, 09-Dec-2026, 1, 999, 5\nZZZ, EQ, 09-Dec-2026, 1, 2, 10", "2026-12-09",master.rows);
 assert.deepEqual(rows.map(r=>[r.symbol,r.change,r.volume]),[["ABC",5,50],["DEF",0,20]]);
 assert.deepEqual(parseCashHeatmap(cashCsv,"2026-12-08",master.rows),[]);
 assert.deepEqual(parseCashHeatmap(cashHeader+"ABC, EQ, 09-Dec-2026, 0, 100, 1\nDEF, EQ, 09-Dec-2026, 10, 10, 0", "2026-12-09",master.rows),[]);
 assert.deepEqual(parseCashHeatmap(cashCsv+"ABC, EQ, 09-Dec-2026, 100, 105, 50\n", "2026-12-09",master.rows).map(r=>r.symbol),["DEF"]);
});
test("ALL NSE uses one dated cash report when the index API fails, retaining real zero moves",async()=>{
 const calls:string[]=[];const time=Date.parse("2026-12-09T21:00:00Z");
 const loader=createHeatmapLoader(async u=>{calls.push(String(u));return String(u).includes("09122026.csv")?new Response(cashCsv):new Response("",{status:503});},async()=>master,()=>time);
 const s=await loader("ALL NSE");assert.equal(s.quoteSource,"nse-cash-eod");assert.equal(s.sourceTime,"2026-12-09");assert.equal(heatmapCoverage(s.rows).quoted,2);assert.ok(validHeatmapSnapshot(s,"ALL NSE"));assert.equal(calls.length,2);
});
test("cash report falls back to a preceding available session without mixing quotes",async()=>{
 const time=Date.parse("2026-12-09T21:00:00Z");
 const loader=createHeatmapLoader(async u=>String(u).includes("08122026.csv")?new Response(cashCsv.replaceAll("09-Dec","08-Dec")):new Response("",{status:503}),async()=>master,()=>time);
 const s=await loader("ALL NSE");assert.equal(s.sourceTime,"2026-12-08");assert.equal(s.quoteSource,"nse-cash-eod");
});

import {indexConstituentUrl,parseIndexConstituents} from "../src/lib/index-constituents.js";
const membershipCsv='Company Name,Industry,Symbol,Series,ISIN Code\n"Alpha, Ltd",IT,ABC,EQ,INE000A01012\nDelta Company,IT,DEF,EQ,INE000B01012\nDummy Example,IT,DUMMYABC,EQ,DUM510W01014\n';
test("constituent file allowlist and strict parser preserve exact series and omit exchange dummy entries",()=>{
 assert.equal(new Set(HEATMAP_SCOPES.map(indexConstituentUrl)).size,17);
 assert.equal(indexConstituentUrl("__proto__"),null);assert.equal(indexConstituentUrl("../foo"),null);
 assert.deepEqual(parseIndexConstituents(membershipCsv).map(r=>[r.symbol,r.name,r.series]),[["ABC","Alpha, Ltd","EQ"],["DEF","Delta Company","EQ"]]);
 assert.deepEqual(parseIndexConstituents(membershipCsv+"Duplicate,IT,ABC,EQ,INE000A01012\n"),[]);
 assert.deepEqual(parseIndexConstituents(membershipCsv+"Malformed,IT,ZZZ,EQ,INVALID\n"),[]);
});
test("index provider failure recovers with current constituents and one dated cash session",async()=>{
 const now=Date.parse("2026-12-09T21:00:00Z"),calls:string[]=[];
 const loader=createHeatmapLoader(async u=>{const url=String(u);calls.push(url);return url.includes("ind_niftyitlist.csv")?new Response(membershipCsv):url.includes("09122026.csv")?new Response(cashCsv+"ZZZ, EQ, 09-Dec-2026, 100, 999, 50\n"):new Response("",{status:503});},async()=>{throw Error("index does not need listing catalogue")},()=>now);
 const s=await loader("NIFTY IT");assert.equal(s.quoteSource,"nse-cash-eod");assert.equal(s.sourceTime,"2026-12-09");assert.equal(s.membershipAt,new Date(now).toISOString());assert.equal(s.catalogueAt,null);assert.deepEqual(s.rows.map(r=>[r.symbol,r.change]),[["ABC",5],["DEF",0]]);assert.ok(validHeatmapSnapshot(s,"NIFTY IT"));assert.equal(calls.length,3);
 assert.equal(validHeatmapSnapshot({...s,membershipAt:undefined},"NIFTY IT"),false);
});
test("index membership survives quote outage without fabricating changes; recovery is retryable",async()=>{
 let now=Date.parse("2026-12-09T21:00:00Z"),cash=false,calls=0;
 const loader=createHeatmapLoader(async u=>{calls++;return String(u).includes("ind_niftybanklist.csv")?new Response(membershipCsv):cash&&String(u).includes("09122026.csv")?new Response(cashCsv):new Response("",{status:503});},async()=>master,()=>now);
 const d=await loader("NIFTY BANK");assert.equal(d.quoteStatus,"unavailable");assert.equal(d.rows.length,2);assert.equal(heatmapCoverage(d.rows).missing,2);assert.ok(validHeatmapSnapshot(d,"NIFTY BANK"));const initial=calls;await loader("NIFTY BANK");assert.equal(calls,initial);
 now+=31_000;cash=true;const fresh=await loader("NIFTY BANK");assert.equal(fresh.quoteSource,"nse-cash-eod");assert.equal(heatmapCoverage(fresh.rows).quoted,2);
 now+=121_000;cash=false;const stale=await loader("NIFTY BANK");assert.equal(stale.stale,true);assert.equal(stale.sourceTime,fresh.sourceTime);assert.deepEqual(stale.rows,fresh.rows);
});

import {heatmapStrength} from "../src/lib/index-heatmap.js";
test("heatmap magnitude bands are symmetric, fixed and distinguish missing from flat",()=>{
 assert.deepEqual([null,0,0.5,-0.5,1,-1,2.99,3,-3,7.99,8,-20].map(heatmapStrength),["none","none","low","low","medium","medium","medium","high","high","high","extreme","extreme"]);
});
