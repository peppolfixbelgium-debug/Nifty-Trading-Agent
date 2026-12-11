import test from "node:test";
import assert from "node:assert/strict";
import { getMarketChart, listChartSymbols } from "../src/lib/chart-data.js";

test("market chart universe includes stocks and broad/sector indices", () => {
  const instruments = listChartSymbols();
  const symbols = instruments.map((item) => item.symbol);
  assert.ok(instruments.length >= 40);
  assert.equal(new Set(symbols).size, symbols.length);
  assert.ok(symbols.includes("^NSEI"));
  assert.ok(symbols.includes("^CNXIT"));
  assert.ok(symbols.includes("RELIANCE.NS"));
});

test("chart adapter rejects unsupported instruments before making a provider request", async () => {
  await assert.rejects(
    () => getMarketChart("UNSUPPORTED-TICKER", "1D"),
    /supported chart universe/i
  );
});


import { ChartLookupError, resolveChartSymbol } from "../src/lib/chart-data.js";
import { listingChartSymbol, normalizeChartTicker } from "../src/lib/chart-symbol.js";
import { createCatalogueLoader } from "../src/lib/nse-catalogue-source.js";
import type { Listing } from "../src/lib/market-catalogue.js";
const fixture: Listing = {exchange:"NSE",symbol:"NEWCO",name:"New Company Fixture",series:"EQ"};
test("chart lookup verifies exact NSE EQ listing and preserves curated index shortcut",async()=>{
 const load=async()=>({rows:[fixture,{...fixture,symbol:"OTHER",series:"BE"},{...fixture,symbol:"BSECO",exchange:"BSE" as const}],at:0,stale:false});
 assert.deepEqual(await resolveChartSymbol("NEWCO.NS",load),{symbol:"NEWCO.NS",name:"New Company Fixture",instrumentSource:"NSE listing file"});
 assert.equal((await resolveChartSymbol("^NSEI",()=>{throw Error("unexpected lookup");})).instrumentSource,"curated");
 assert.equal((await resolveChartSymbol("reliance",load)).symbol,"RELIANCE.NS");
 for(const bad of ["NEWCO","NEW.NS","OTHER.NS","BSECO.NS","^OTHER","https://example.com","../NEWCO.NS"]){
  await assert.rejects(()=>resolveChartSymbol(bad,load),(error:unknown)=>error instanceof ChartLookupError&&error.status===400);
 }
 assert.equal(normalizeChartTicker(" newco.ns "),"NEWCO.NS");
 assert.equal(normalizeChartTicker("NEWCO.BO"),null);
 assert.equal(listingChartSymbol({...fixture,series:"BE"}),null);
});
test("chart lookup fails closed when catalogue refresh is unavailable or stale",async()=>{
 for(const load of [async()=>{throw Error("provider");},async()=>({rows:[fixture],at:0,stale:true})]){
  await assert.rejects(()=>resolveChartSymbol("NEWCO.NS",load),(error:unknown)=>error instanceof ChartLookupError&&error.status===503);
 }
});
test("catalogue cache coalesces requests, exposes stale fallback and throttles failing refresh",async()=>{
 let time=1000,calls=0,fail=false;
 const fetcher: typeof fetch = async()=>{calls++;return new Response(fail?"Unavailable":"SYMBOL,NAME OF COMPANY,SERIES\nNEWCO,New Company,EQ\n",{status:fail?503:200});};
 const load=createCatalogueLoader(fetcher,()=>time);
 const [first,second]=await Promise.all([load(),load()]);
 assert.equal(calls,1);assert.deepEqual(first,second);assert.equal(first.stale,false);
 time+=3_600_001;fail=true;
 assert.equal((await load()).stale,true);
 assert.equal((await load()).at,1000);assert.equal(calls,2);
 time+=30_001;fail=false;
 assert.equal((await load()).stale,false);assert.equal(calls,3);
});
test("verified catalogue instrument chart requests only the verified provider path and checks identity",async()=>{
 const loadCatalogue=async()=>({rows:[fixture],at:0,stale:false});
 let calls=0;
 const provider=(symbol:string):typeof fetch=>async(input)=>{
  calls++;
  assert.equal(new URL(String(input)).pathname,"/v8/finance/chart/NEWCO.NS");
  return Response.json({chart:{result:[{meta:{symbol},timestamp:[Math.floor(Date.now()/1000)-172800],indicators:{quote:[{open:[100],high:[105],low:[95],close:[102],volume:[2000]}]}}]}});
 };
 await assert.rejects(()=>getMarketChart("MISSING.NS","1Y",true,{loadCatalogue,fetcher:provider("NEWCO.NS")}),/No matching NSE EQ/);
 assert.equal(calls,0);
 await assert.rejects(()=>getMarketChart("NEWCO.NS","1Y",true,{loadCatalogue,fetcher:provider("WRONG.NS")}),/different instrument/);
 const result=await getMarketChart("NEWCO.NS","1Y",true,{loadCatalogue,fetcher:provider("NEWCO.NS")});
 assert.equal(result.symbol,"NEWCO.NS");assert.equal(result.instrumentSource,"NSE listing file");assert.equal(result.candles[0].close,102);assert.equal(calls,2);
});
