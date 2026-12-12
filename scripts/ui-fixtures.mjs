// Synthetic data only, isolated to browser verification.
const base = {lastPrice:1234.56,changePct:1.24,sma20:1200,sma50:1100,sma200:1000,ema20:1210,ema50:1120,rsi14:55,atr14:20,relativeVolume:1.6,trigger:1250,stop:1190,target:1370,riskReward:2,quantity:8,positionValueInr:9876,riskBudgetInr:1000};
export const scanFixture = {
 generatedAt:"2026-12-08T10:00:00Z",cached:false,dataSource:"UI test fixture — synthetic data",
 market:{ticker:"^NSEI",lastPrice:25000,changePct:0.42,sma50:24000,sma200:23000,regime:"BULLISH",vix:14,vixLabel:"NORMAL"},
 params:{capitalInr:100000,requestedRiskInr:1000,effectiveRiskInr:1000,maxPositionPct:10,maxRiskPct:1},
 results:[
  {...base,symbol:"RELIANCE.NS",name:"Reliance Industries",action:"WATCH",reason:"Synthetic watch fixture with a deliberately long explanation to verify responsive wrapping."},
  {...base,symbol:"INFY.NS",name:"Infosys",action:"TRIGGERED",reason:"Synthetic trigger fixture."},
  {...base,symbol:"TCS.NS",name:"Tata Consultancy Services",action:"AVOID",changePct:-1.23,reason:"Synthetic avoid fixture."},
  {...base,symbol:"WIPRO.NS",name:"Wipro",action:"ERROR",lastPrice:null,changePct:null,relativeVolume:null,reason:"Synthetic provider failure."}
 ],warnings:["UI test fixture: one instrument unavailable."]
};
export const mixedSourceScanFixture = {
  ...scanFixture,
  market: {...scanFixture.market, sourceSessionDate:"2026-12-07", vixSourceSessionDate:"2026-12-07"},
  results: scanFixture.results.map((row, i) => ({
    ...row, sourceSessionDate: ["2026-12-07", "2026-12-04", null, null][i]
  }))
};
export function chartFixture(url){
 const symbol=url.searchParams.get("symbol")??"^NSEI",range=url.searchParams.get("range")??"1Y";
 return {symbol,name:symbol==="NEWCO.NS"?"New Company Fixture":symbol,instrumentSource:symbol==="NEWCO.NS"?"NSE listing file":"curated",range,interval:"1d",dataSource:"Synthetic UI test data",freshness:"completed-candles",generatedAt:"2026-12-08T10:00:00Z",candles:Array.from({length:220},(_,i)=>{const open=24000+i*4+Math.sin(i/6)*180;return {time:Date.UTC(2025,0,1+i),open,high:open+50,low:open-40,close:open+Math.sin(i)*25,volume:100000+i*200};})};
}

export function strategyFixture(url, active=false){
 const q=url.searchParams;
 const period={startDate:"2021-12-08",endDate:"2026-12-07"};
 const metrics={period,tradeCount:40,wins:23,losses:17,winRatePct:57.5,profitFactor:1.2,expectancyR:.12,totalReturnPct:2,finalEquityInr:102000,netProfitInr:2000,maxDrawdownPct:3,totalCostsInr:100,accounting:{closedTradeNetPnlInr:2000,equityDerivedNetPnlInr:2000,reconciliationDifferenceInr:0,toleranceInr:1,reconciled:true}};
 return {generatedAt:"2026-12-08T10:00:00Z",dataSource:"Synthetic UI fixture",config:{years:Number(q.get("years")??5),capitalInr:Number(q.get("capital")??100000),riskPerTradeInr:Number(q.get("risk")??1000),costBpsPerSide:Number(q.get("costBps")??10),minimumTradesForRanking:Number(q.get("minTrades")??30),universe:q.get("universe")??"all",strategy:q.get("strategy")??"all",direction:q.get("direction")??"both",timeframe:"daily"},coverage:{status:"LIMITED",requestedPeriod:period,symbolsRequested:43,symbolsFetched:42,symbolsWithFullWindow:40,excludedSymbols:[{symbol:"FIXTURE.NS",name:"Synthetic instrument",reason:"Insufficient history"}],notes:["Synthetic fixture: only 40 of 43 requested instruments have full history."]},split:{inSamplePct:60,validationPct:20,finalTestPct:20,finalTestUsedForRanking:false},evaluatedCombinations:40,qualifiedCombinations:1,candidates:[{rank:1,symbol:"TITAN.NS",name:"Titan Company",strategy:"mean-reversion",strategyName:"Mean reversion",direction:"SHORT",currentSignal:active,signalDate:"2026-12-07",signalClose:active?1234:null,referenceStop:active?1250:null,referenceTarget:active?1200:null,inSample:metrics,validation:metrics,finalTest:metrics,rankingBasis:"Synthetic",executionStatus:"SHORT_THEORETICAL_ONLY",caveat:"Synthetic only"}],warnings:[],limitations:["Synthetic data; research only."]};
}

