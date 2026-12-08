// Synthetic data only, isolated to browser verification.
const base = {lastPrice:1234.56,changePct:1.24,sma20:1200,sma50:1100,sma200:1000,rsi14:55,atr14:20,relativeVolume:1.6,trigger:1250,stop:1190,target:1370,riskReward:2,quantity:8,positionValueInr:9876,riskBudgetInr:1000};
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
export function chartFixture(url){
 const symbol=url.searchParams.get("symbol")??"^NSEI",range=url.searchParams.get("range")??"1Y";
 return {symbol,name:symbol,range,interval:"1d",dataSource:"Synthetic UI test data",freshness:"completed-candles",generatedAt:"2026-12-08T10:00:00Z",candles:Array.from({length:220},(_,i)=>{const open=24000+i*4+Math.sin(i/6)*180;return {time:Date.UTC(2025,0,1+i),open,high:open+50,low:open-40,close:open+Math.sin(i)*25,volume:100000+i*200};})};
}
