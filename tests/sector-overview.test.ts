import {test} from "node:test";
import assert from "node:assert/strict";
import {SECTOR_SCOPES,rankedSectors,summarizeSector,validSectorOverview} from "../src/lib/sector-overview.js";
import {createSectorOverviewLoader} from "../src/lib/sector-overview-handler.js";
const now=Date.parse("2026-12-10T03:00:00Z"),at=new Date(now).toISOString();
const header="Company Name,Industry,Symbol,Series,ISIN Code\n";
const members=header+"Alpha,IT,ABC,EQ,INE000A01012\nDelta,IT,DEF,EQ,INE000B01012\n";
const cashHeader="SYMBOL, SERIES, DATE1, PREV_CLOSE, CLOSE_PRICE, TTL_TRD_QNTY\n";
const cash=cashHeader+"ABC, EQ, 09-Dec-2026, 100, 105, 50\nDEF, EQ, 09-Dec-2026, 100, 99, 20\n";
const empty=()=>new Response("",{status:503});
test("sector ranking is equal-weight and excludes incomplete data rather than treating it as zero",()=>{
 const membership={rows:[{symbol:"ABC",name:"Alpha"},{symbol:"DEF",name:"Delta"}],at};
 const quotes=[{symbol:"ABC",name:"Alpha",change:5,volume:50},{symbol:"DEF",name:"Delta",change:-1,volume:20}];
 const complete=summarizeSector("NIFTY IT",membership,quotes),partial=summarizeSector("NIFTY BANK",membership,quotes.slice(0,1));
 assert.equal(complete.mean,2);assert.equal(partial.mean,null);assert.equal(partial.quoted,1);assert.equal(complete.up,1);assert.equal(complete.down,1);
 assert.deepEqual(rankedSectors([partial,complete]).map(r=>r.scope),["NIFTY IT","NIFTY BANK"]);
 assert.equal(summarizeSector("NIFTY AUTO",null,quotes).total,null);
});
test("all sector comparisons share one report and coalesce concurrent requests",async()=>{
 const calls:string[]=[];const loader=createSectorOverviewLoader(async u=>{const url=String(u);calls.push(url);return url.includes("/content/indices/")?new Response(members):url.includes("09122026.csv")?new Response(cash):empty();},()=>now);
 const [a,b]=await Promise.all([loader(),loader()]);assert.deepEqual(a,b);assert.ok(validSectorOverview(a));assert.equal(a.session,"2026-12-09");assert.equal(a.rows.length,SECTOR_SCOPES.length);assert.ok(a.rows.every(r=>r.mean===2));assert.equal(calls.filter(u=>u.includes("sec_bhavdata")).length,1);assert.equal(calls.length,10);
 await loader();assert.equal(calls.length,10);
 assert.equal(validSectorOverview({...a,session:null}),false);assert.equal(validSectorOverview({...a,rows:[...a.rows.slice(1),a.rows[1]]}),false);
});
test("unavailable membership and conflicting series remain unranked; other sector results are retained",async()=>{
 const loader=createSectorOverviewLoader(async u=>{const url=String(u);return url.includes("niftybanklist")?empty():url.includes("niftyitlist")?new Response(members.replace("ABC,EQ","ABC,BE")):url.includes("/content/indices/")?new Response(members):url.includes("09122026.csv")?new Response(cash):empty();},()=>now);
 const a=await loader();assert.ok(validSectorOverview(a));assert.equal(a.rows.find(r=>r.scope==="NIFTY BANK")?.total,null);assert.ok(a.rows.filter(r=>r.total!==null).every(r=>r.quoted===1&&r.mean===null));
});
test("failed refresh preserves the entire comparable prior session and throttles retry",async()=>{
 let t=now,available=true,calls=0;
 const loader=createSectorOverviewLoader(async u=>{calls++;return available?String(u).includes("/content/indices/")?new Response(members):String(u).includes("09122026.csv")?new Response(cash):empty():empty();},()=>t);
 const original=await loader();t+=121_000;available=false;const stale=await loader();assert.equal(stale.stale,true);assert.equal(stale.session,original.session);assert.deepEqual(stale.rows,original.rows);const c=calls;await loader();assert.equal(calls,c);
 t+=24*60*60_000;const degraded=await loader();assert.equal(degraded.session,null);assert.ok(validSectorOverview(degraded));assert.ok(degraded.rows.every(r=>r.total===null&&r.mean===null));
});
