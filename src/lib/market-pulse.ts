import {heatmapCoverage,heatmapRows,type HeatmapRow,type HeatmapSnapshot} from "./index-heatmap.js";

const LIMIT=5;
export type MarketPulse=Omit<HeatmapSnapshot,"rows"|"membershipAt"> & {
 coverage:ReturnType<typeof heatmapCoverage>;
 gainers:HeatmapRow[];
 losers:HeatmapRow[];
};
/** Summarize the complete listing snapshot, not the scanner or a paginated subset. */
export function summarizeMarketPulse(snapshot:HeatmapSnapshot):MarketPulse{
 const {rows,membershipAt:_,...metadata}=snapshot;
 return {...metadata,coverage:heatmapCoverage(rows),
  gainers:heatmapRows(rows,"","up","change").slice(0,LIMIT),
  losers:heatmapRows(rows,"","down","losers").slice(0,LIMIT)};
}
export function validMarketPulse(value:unknown):value is MarketPulse{
 if(!value||typeof value!=="object")return false;
 const s=value as MarketPulse,c=s.coverage;
 const date=(v:unknown)=>typeof v==="string"&&Number.isFinite(Date.parse(v));
 const count=(v:unknown)=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
 if(s.scope!=="ALL NSE"||!date(s.retrievedAt)||!date(s.catalogueAt)||typeof s.stale!=="boolean"||
 typeof s.catalogueStale!=="boolean"||!c||![c.total,c.quoted,c.up,c.down,c.flat,c.missing].every(count)||
 c.total<1||c.up+c.down+c.flat!==c.quoted||c.quoted+c.missing!==c.total||
 (s.sourceTime!==null&&typeof s.sourceTime!=="string"))return false;
 if(s.quoteStatus==="available"){
  if(!c.quoted||!["nse-cash-eod","nse-index"].includes(s.quoteSource??""))return false;
  if(s.quoteSource==="nse-cash-eod"&&(!s.sourceTime||!/^\d{4}-\d{2}-\d{2}$/.test(s.sourceTime)||!date(s.sourceTime)||new Date(s.sourceTime).toISOString().slice(0,10)!==s.sourceTime))return false;
 }else if(s.quoteStatus!=="unavailable"||c.quoted!==0||s.quoteSource!=="none"||s.sourceTime!==null)return false;
 const validList=(rows:HeatmapRow[],expected:number,direction:1|-1)=>{
  if(!Array.isArray(rows)||rows.length!==Math.min(LIMIT,expected))return false;
  return rows.every((r,i)=>r&&typeof r.symbol==="string"&&/^[A-Z0-9&.-]{1,30}$/.test(r.symbol)&&
   typeof r.name==="string"&&typeof r.change==="number"&&Number.isFinite(r.change)&&r.change*direction>0&&
   (r.volume===null||(typeof r.volume==="number"&&Number.isFinite(r.volume)&&r.volume>=0))&&
   (i===0||rows[i-1].change!*direction>=r.change*direction));
 };
 return validList(s.gainers,c.up,1)&&validList(s.losers,c.down,-1)&&
  new Set([...s.gainers,...s.losers].map(r=>r.symbol)).size===s.gainers.length+s.losers.length;
}
