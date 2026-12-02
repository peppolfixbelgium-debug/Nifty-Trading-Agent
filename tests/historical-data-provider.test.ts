import test from "node:test";
import assert from "node:assert/strict";
import { buildHistoricalInstrumentSeries, toExploratoryBacktestStocks } from "../src/lib/historical-data-provider.js";
import { buildSymbolLifecycleRegistry, type SymbolAlias, type SymbolLifecycleSource } from "../src/lib/symbol-continuity.js";
import type { Candle } from "../src/lib/types.js";
const source: SymbolLifecycleSource = { title:"Official exchange notice", url:"https://www.nseindia.com/corporates/corporateActions", publishedDate:"2020-01-01", sha256:"a".repeat(64) };
const alias=(symbol:string,from:string,to:string|null):SymbolAlias=>({instrumentId:"I-1",symbol,validFrom:from,validTo:to,source});
const lifecycle=buildSymbolLifecycleRegistry({aliases:[alias("OLD","2020-01-01","2023-06-01"),alias("NEW","2023-06-01",null)]});
const candle=(date:string,close:number):Candle=>({time:Date.parse(date+"T12:00:00Z"),open:close,high:close+1,low:close-1,close,volume:100});
test("joins historical ticker aliases into one instrument series without future mapping leakage",()=>{
 const r=buildHistoricalInstrumentSeries({lifecycle,histories:[{symbol:"OLD",candles:[candle("2023-05-31",100)]},{symbol:"NEW",candles:[candle("2023-06-01",110)]}]});
 assert.equal(r.status,"LIMITED");assert.equal(r.series.length,1);assert.deepEqual(r.series[0]!.symbols,["NEW","OLD"]);assert.equal(r.series[0]!.candles.length,2);
});
test("fails closed when a raw ticker has no mapping on the candle date",()=>{
 const r=buildHistoricalInstrumentSeries({lifecycle,histories:[{symbol:"NEW",candles:[candle("2023-05-31",100)]}]});
 assert.equal(r.status,"FAIL");assert.equal(r.series.length,0);assert.equal(r.issues[0]!.code,"UNRESOLVED_SYMBOL");
});
test("preserves delisted historical candles but marks them non-tradable",()=>{
 const delisted=buildSymbolLifecycleRegistry({aliases:[{...alias("OLD","2020-01-01",null)}],delistings:[{instrumentId:"I-1",effectiveDate:"2023-06-01",source}]});
 const r=buildHistoricalInstrumentSeries({lifecycle:delisted,histories:[{symbol:"OLD",candles:[candle("2023-05-31",100),candle("2023-06-01",90)]}]});
 assert.equal(r.status,"LIMITED");assert.equal(r.series[0]!.candles[0]!.tradable,true);assert.equal(r.series[0]!.candles[1]!.tradable,false);assert.equal(r.series[0]!.candles[1]!.delisted,true);
});
test("applies split adjustment to pre-ex-date candles and leaves ex-date candle unchanged",()=>{
 const event={eventId:"SPLIT-1",symbol:"OLD",type:"SPLIT" as const,exDate:"2023-06-01",newShares:2,oldShares:1,source:{title:"Official split notice",url:"https://www.nseindia.com/corporates/corporateActions",publishedDate:"2023-05-01",sha256:"b".repeat(64)}};
 const r=buildHistoricalInstrumentSeries({lifecycle,histories:[{symbol:"OLD",candles:[candle("2023-05-31",100)]},{symbol:"NEW",candles:[candle("2023-06-01",50)]}],corporateActions:[event]});
 assert.equal(r.status,"LIMITED");assert.equal(r.series[0]!.candles[0]!.close,50);assert.equal(r.series[0]!.candles[0]!.volume,200);assert.equal(r.series[0]!.candles[1]!.close,50);
});
test("does not emit any series if corporate action evidence is invalid",()=>{
 const event={eventId:"BAD",symbol:"OLD",type:"SPLIT" as const,exDate:"2023-06-01",newShares:2,oldShares:1,source:{title:"bad",url:"https://example.com/a",publishedDate:null,sha256:"b".repeat(64)}};
 const r=buildHistoricalInstrumentSeries({lifecycle,histories:[{symbol:"OLD",candles:[candle("2023-05-31",100)]}],corporateActions:[event]});
 assert.equal(r.status,"FAIL");assert.equal(r.series.length,0);
});
test("rejects duplicate sessions after ticker histories are joined",()=>{
 const r=buildHistoricalInstrumentSeries({lifecycle,histories:[{symbol:"OLD",candles:[candle("2023-05-31",100)]},{symbol:"NEW",candles:[candle("2023-06-01",110),candle("2023-06-01",111)]}]});
 assert.equal(r.status,"FAIL");assert.ok(r.issues.some(i=>i.code==="DUPLICATE_CANDLE"));
});

test("requires explicit acknowledgement before exploratory backtest bridging",()=>{
 const provider=buildHistoricalInstrumentSeries({lifecycle,histories:[{symbol:"OLD",candles:[candle("2023-05-31",100)]}]});
 assert.throws(()=>toExploratoryBacktestStocks({provider,acknowledgeLimitedData:false}),/explicit acknowledgement/);
});
test("bridges clean limited history using stable instrument IDs and preserves warnings",()=>{
 const provider=buildHistoricalInstrumentSeries({lifecycle,histories:[{symbol:"OLD",candles:[candle("2023-05-31",100)]},{symbol:"NEW",candles:[candle("2023-06-01",110)]}]});
 const result=toExploratoryBacktestStocks({provider,acknowledgeLimitedData:true,instrumentNames:{"I-1":"Example instrument"}});
 assert.equal(result.status,"LIMITED");assert.equal(result.stocks[0]!.symbol,"I-1");assert.equal(result.stocks[0]!.name,"Example instrument");assert.equal(result.stocks[0]!.candles.length,2);assert.ok(result.warnings.some(x=>x.includes("survivorship bias")));
});
test("refuses delisted candles because the current engine cannot enforce tradability",()=>{
 const delisted=buildSymbolLifecycleRegistry({aliases:[alias("OLD","2020-01-01",null)],delistings:[{instrumentId:"I-1",effectiveDate:"2023-06-01",source}]});
 const provider=buildHistoricalInstrumentSeries({lifecycle:delisted,histories:[{symbol:"OLD",candles:[candle("2023-06-01",90)]}]});
 assert.throws(()=>toExploratoryBacktestStocks({provider,acknowledgeLimitedData:true}),/Delisted or non-tradable/);
});
