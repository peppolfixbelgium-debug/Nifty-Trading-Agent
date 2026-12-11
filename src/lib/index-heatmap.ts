export const HEATMAP_SCOPES = ["NIFTY TOTAL MARKET","NIFTY 50","NIFTY NEXT 50","NIFTY 100","NIFTY 200","NIFTY 500","NIFTY MIDCAP 150","NIFTY SMALLCAP 250","NIFTY BANK","NIFTY IT","NIFTY PHARMA","NIFTY AUTO","NIFTY FMCG","NIFTY METAL","NIFTY ENERGY","NIFTY REALTY","NIFTY FINANCIAL SERVICES"] as const;
export type HeatmapRow={symbol:string;name:string;change:number|null;volume:number|null};
export function parseIndexHeatmap(payload:unknown,scope:string):HeatmapRow[]{
 const data=(payload as {data?:unknown})?.data;
 if(!Array.isArray(data))throw Error("Invalid index snapshot");
 const seen=new Set<string>();
 return data.flatMap(r=>{
 if(!r||typeof r.symbol!=="string"||r.symbol===scope||r.symbol.includes(" ")||!/^[A-Z0-9&.-]{1,30}$/.test(r.symbol)||seen.has(r.symbol))return [];
 seen.add(r.symbol);
 const num=(x:unknown)=>typeof x==="number"&&Number.isFinite(x)?x:null;
 return [{symbol:r.symbol,name:typeof r.meta?.companyName==="string"?r.meta.companyName:r.symbol,change:num(r.pChange),volume:typeof r.totalTradedVolume==="number"&&r.totalTradedVolume>=0?num(r.totalTradedVolume):null}];
 });
}

export function joinListingCoverage(listings:readonly {symbol:string;name:string}[],quotes:readonly HeatmapRow[]):HeatmapRow[]{
 const lookup=new Map(quotes.map(r=>[r.symbol,r]));
 return listings.map(r=>({...r,change:lookup.get(r.symbol)?.change??null,volume:lookup.get(r.symbol)?.volume??null}));
}


export type HeatmapSnapshot = {
 rows: HeatmapRow[]; scope: string; retrievedAt: string; sourceTime: string | null;
 quoteSource?: "nse-cash-eod" | "nse-index" | "none";
 membershipAt?: string; // retrieval time of the currently published index constituent list
 stale: boolean; quoteStatus: "available" | "unavailable"; catalogueAt: string | null; catalogueStale: boolean;
};
/** Absolute percentage move bands, independent of the selected filter or scope. */
export function heatmapStrength(change:number|null):"none"|"low"|"medium"|"high"|"extreme"{
 if(change===null||change===0||!Number.isFinite(change))return "none";
 const magnitude=Math.abs(change);return magnitude<1?"low":magnitude<3?"medium":magnitude<8?"high":"extreme";
}
export type HeatmapMovement = "all" | "up" | "down" | "flat" | "missing";
export type HeatmapSort = "change" | "losers" | "volume" | "symbol";
export function heatmapCoverage(rows: readonly HeatmapRow[]) {
 const up=rows.filter(r=>r.change!==null&&r.change>0).length;
 const down=rows.filter(r=>r.change!==null&&r.change<0).length;
 const flat=rows.filter(r=>r.change===0).length;
 const quoted=up+down+flat;
 return {total:rows.length,quoted,up,down,flat,missing:rows.length-quoted};
}
export function heatmapRows(rows: readonly HeatmapRow[], query: string, filter: HeatmapMovement, sort: HeatmapSort) {
 const q=query.trim().toLowerCase();
 return rows.filter(r=>(r.symbol+" "+r.name).toLowerCase().includes(q)&&
   (filter==="all"||(filter==="missing"?r.change===null:r.change!==null&&(filter==="up"?r.change>0:filter==="down"?r.change<0:r.change===0))))
 .sort((a,b)=>{
   const delta=sort==="symbol"?0:sort==="volume"?(b.volume??-1)-(a.volume??-1):sort==="losers"?(a.change??Infinity)-(b.change??Infinity):(b.change??-Infinity)-(a.change??-Infinity);
   return delta||a.symbol.localeCompare(b.symbol);
 });
}
export function validHeatmapSnapshot(value: unknown, scope: string): value is HeatmapSnapshot {
 if(!value||typeof value!=="object")return false;
 const s=value as HeatmapSnapshot;
 const date=(v:unknown)=>typeof v==="string"&&Number.isFinite(Date.parse(v));
 const finite=(v:unknown)=>typeof v==="number"&&Number.isFinite(v);
 return s.scope===scope&&date(s.retrievedAt)&&typeof s.stale==="boolean"&&(s.sourceTime===null||typeof s.sourceTime==="string")&&
   (s.quoteSource===undefined||s.quoteSource==="nse-index"||s.quoteSource==="none"||s.quoteSource==="nse-cash-eod")&&
   (s.quoteSource!=="nse-cash-eod"||((scope==="ALL NSE"||date(s.membershipAt))&&s.quoteStatus==="available"&&typeof s.sourceTime==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s.sourceTime)&&date(s.sourceTime)))&&
   (s.quoteSource!=="none"||s.quoteStatus==="unavailable")&&
   (s.membershipAt===undefined||(scope!=="ALL NSE"&&date(s.membershipAt)&&(s.quoteSource==="nse-cash-eod"||s.quoteSource==="none")))&&
   (scope==="ALL NSE"||s.quoteStatus!=="unavailable"||date(s.membershipAt))&&
   (s.quoteStatus==="available"||s.quoteStatus==="unavailable")&&typeof s.catalogueStale==="boolean"&&
   (scope==="ALL NSE"?date(s.catalogueAt):s.catalogueAt===null)&&Array.isArray(s.rows)&&s.rows.length>0&&s.rows.every(r=>r&&
     typeof r.symbol==="string"&&/^[A-Z0-9&.-]{1,30}$/.test(r.symbol)&&typeof r.name==="string"&&
     (r.change===null||finite(r.change))&&(r.volume===null||(finite(r.volume)&&r.volume>=0)))&&
   new Set(s.rows.map(r=>r.symbol)).size===s.rows.length&&
   (s.quoteStatus==="available"?s.rows.some(r=>r.change!==null):s.rows.every(r=>r.change===null&&r.volume===null));
}
