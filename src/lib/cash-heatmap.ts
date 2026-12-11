import {parseCsv,type Listing} from "./market-catalogue.js";
import type {HeatmapRow} from "./index-heatmap.js";

const MONTHS=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
// Calendar days in IST. A report for today is never requested before the normal close.
// Missing reports (holidays, publication delay) are skipped; the report date is always exposed.
export function cashReportDates(now:number):string[]{
 const ist=new Date(now+330*60_000);
 const date=new Date(Date.UTC(ist.getUTCFullYear(),ist.getUTCMonth(),ist.getUTCDate()));
 if(ist.getUTCHours()*60+ist.getUTCMinutes()<15*60+30)date.setUTCDate(date.getUTCDate()-1);
 const days:string[]=[];
 for(let i=0;i<4;i++,date.setUTCDate(date.getUTCDate()-1)){
  // Include weekends: special trading sessions can have valid reports.
  days.push(date.toISOString().slice(0,10));
 }
 return days;
}
export function cashReportUrl(day:string):string{
 return `https://archives.nseindia.com/products/content/sec_bhavdata_full_${day.slice(8,10)}${day.slice(5,7)}${day.slice(0,4)}.csv`;
}
export function parseCashHeatmap(csv:string,day:string,listings:readonly Listing[]):HeatmapRow[]{
 const [header,...records]=parseCsv(csv);if(!header)return [];
 const keys=header.map(s=>s.replace(/^\uFEFF/,"").trim().toUpperCase());
 const indices=["SYMBOL","SERIES","DATE1","PREV_CLOSE","CLOSE_PRICE","TTL_TRD_QNTY"].map(k=>keys.indexOf(k));
 if(indices.some(i=>i<0))return [];
 const expected=`${day.slice(8,10)}-${MONTHS[Number(day.slice(5,7))-1]}-${day.slice(0,4)}`.toUpperCase();
 const master=new Map(listings.filter(r=>r.exchange==="NSE").map(r=>[`${r.symbol}|${r.series}`,r]));
 const available=new Map<string,HeatmapRow>();const seen=new Set<string>();
 const num=(v:string|undefined)=>v&&/^\d+(?:\.\d+)?$/.test(v)?Number(v):NaN;
 for(const row of records){
  const [symbol,series,date,prev,close,qty]=indices.map(i=>row[i]?.trim()??"");
  const listing=master.get(`${symbol}|${series}`);
  if(!listing||date.toUpperCase()!==expected)continue;
  if(seen.has(symbol)){available.delete(symbol);continue;}seen.add(symbol);
  const p=num(prev),c=num(close),v=num(qty);
  if(!Number.isFinite(p)||!Number.isFinite(c)||p<=0||c<=0||!Number.isFinite(v)||v<=0||!Number.isInteger(v))continue;
  const change=(c-p)/p*100;
  if(Number.isFinite(change))available.set(symbol,{symbol,name:listing.name,change,volume:v});
 }
 return [...available.values()];
}
export async function loadCashHeatmap(fetcher:typeof fetch,listings:readonly Listing[],now:number){
 // Bound total latency and avoid a request per symbol. Prefer newest report, never mix sessions.
 const deadline=Date.now()+12_000;
 for(const day of cashReportDates(now)){
  const remaining=deadline-Date.now();if(remaining<=0)break;
  try{
   const response=await fetcher(cashReportUrl(day),{signal:AbortSignal.timeout(Math.min(4000,remaining))});
   if(!response.ok)continue;
   const csv=await response.text();if(csv.length>5_000_000)continue;
   const rows=parseCashHeatmap(csv,day,listings);
   if(rows.length)return {rows,day};
  }catch{ /* Try the preceding dated report. */ }
 }
 return null;
}
