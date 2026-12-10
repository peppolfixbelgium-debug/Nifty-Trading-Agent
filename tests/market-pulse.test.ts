import {test} from "node:test";
import assert from "node:assert/strict";
import {summarizeMarketPulse,validMarketPulse} from "../src/lib/market-pulse.js";
import type {HeatmapSnapshot} from "../src/lib/index-heatmap.js";
const snapshot:HeatmapSnapshot={scope:"ALL NSE",retrievedAt:"2026-12-10T03:00:00Z",sourceTime:"2026-12-09",quoteSource:"nse-cash-eod",quoteStatus:"available",stale:false,catalogueAt:"2026-12-10T02:00:00Z",catalogueStale:false,
 rows:[...Array.from({length:8},(_,i)=>({symbol:"UP"+i,name:"Up "+i,change:i+1,volume:10})),...Array.from({length:6},(_,i)=>({symbol:"DOWN"+i,name:"Down "+i,change:-i-1,volume:10})),{symbol:"FLAT",name:"Flat",change:0,volume:1},...Array.from({length:2000},(_,i)=>({symbol:"NONE"+i,name:"None "+i,change:null,volume:null}))]};
test("market pulse aggregates every row, ranks five positive and negative movers, and excludes missing/flat",()=>{
 const pulse=summarizeMarketPulse(snapshot);
 assert.deepEqual(pulse.coverage,{total:2015,quoted:15,up:8,down:6,flat:1,missing:2000});
 assert.deepEqual(pulse.gainers.map(r=>r.symbol),["UP7","UP6","UP5","UP4","UP3"]);
 assert.deepEqual(pulse.losers.map(r=>r.symbol),["DOWN5","DOWN4","DOWN3","DOWN2","DOWN1"]);
 assert.equal("rows" in pulse,false);assert.ok(validMarketPulse(pulse));
});
test("market pulse preserves partial index or directory-only coverage and stale provenance",()=>{
 const partial=summarizeMarketPulse({...snapshot,quoteSource:"nse-index",sourceTime:null,stale:true,catalogueStale:true});
 assert.ok(validMarketPulse(partial));assert.equal(partial.stale,true);assert.equal(partial.catalogueStale,true);
 const empty=summarizeMarketPulse({...snapshot,quoteSource:"none",quoteStatus:"unavailable",sourceTime:null,rows:snapshot.rows.map(r=>({...r,change:null,volume:null}))});
 assert.ok(validMarketPulse(empty));assert.equal(empty.coverage.missing,2015);assert.deepEqual(empty.gainers,[]);assert.deepEqual(empty.losers,[]);
});
test("market pulse rejects malformed counts, session, scope and rankings",()=>{
 const p=summarizeMarketPulse(snapshot);
 for(const invalid of [{...p,scope:"NIFTY 50"},{...p,sourceTime:"2026-02-31"},{...p,coverage:{...p.coverage,quoted:2000}},{...p,gainers:p.gainers.slice(1)},{...p,gainers:[...p.gainers].reverse()},{...p,gainers:[p.gainers[0],...p.gainers.slice(0,4)]},{...p,losers:p.gainers},{...p,quoteStatus:"unavailable"},{...p,catalogueAt:null}])assert.equal(validMarketPulse(invalid),false);
});
test("market pulse valid with zero declining stocks and no false losers",()=>{
 const p=summarizeMarketPulse({...snapshot,rows:snapshot.rows.filter(r=>r.change===null||r.change>=0)});
 assert.ok(validMarketPulse(p));assert.equal(p.coverage.down,0);assert.deepEqual(p.losers,[]);
});
