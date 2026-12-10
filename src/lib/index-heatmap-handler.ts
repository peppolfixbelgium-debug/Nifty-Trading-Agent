import {summarizeMarketPulse} from "./market-pulse.js";
import type {ApiRequest,ApiResponse} from "./api-types.js";
import {HEATMAP_SCOPES,parseIndexHeatmap,joinListingCoverage,type HeatmapSnapshot} from "./index-heatmap.js";
import {fetchIndexConstituents} from "./index-constituents.js";
import {loadCashHeatmap} from "./cash-heatmap.js";
import {getNseCatalogue,type CatalogueSnapshot} from "./nse-catalogue-source.js";

const FRESH_MS=120_000, RETRY_MS=30_000, MAX_AGE_MS=24*60*60*1000;
export function createHeatmapLoader(fetcher:typeof fetch=fetch, catalogue:()=>Promise<CatalogueSnapshot>=getNseCatalogue, now=Date.now){
 const cache=new Map<string,HeatmapSnapshot>();
 const pending=new Map<string,Promise<HeatmapSnapshot>>();
 const retryAfter=new Map<string,number>();
 const degraded=new Map<string,HeatmapSnapshot>();
 async function refresh(scope:string):Promise<HeatmapSnapshot>{
   const previous=cache.get(scope);
   try {
     const index=scope==="ALL NSE"?"NIFTY TOTAL MARKET":scope;
     const url=new URL("https://www.nseindia.com/api/equity-stockIndices");url.searchParams.set("index",index);
     const quoteRequest=fetcher(url,{headers:{accept:"application/json",referer:"https://www.nseindia.com/"},signal:AbortSignal.timeout(10000)}).then(async response=>{
       if(!response.ok)throw Error("Quote source unavailable");
       const payload=await response.json();
       const rows=parseIndexHeatmap(payload,index);
       if(!rows.some(r=>r.change!==null))throw Error("No usable quotes");
       return {rows,sourceTime:typeof payload.timestamp==="string"&&payload.timestamp.trim()?payload.timestamp:null};
     }).catch(()=>null);
     const master=scope==="ALL NSE"?await catalogue():null;
     // A single cash report has much wider listing coverage than the Total Market index.
     // Do not blend different sessions or price definitions into one breadth calculation.
     const cash=master?await loadCashHeatmap(fetcher,master.rows,now()):null;
     if(cash&&master){
       if(previous?.quoteSource==="nse-cash-eod"&&previous.sourceTime&&previous.sourceTime>cash.day&&now()-Date.parse(previous.retrievedAt)<MAX_AGE_MS)throw Error("Keep newer usable report");
       const snapshot:HeatmapSnapshot={rows:joinListingCoverage(master.rows,cash.rows),scope,retrievedAt:new Date(now()).toISOString(),sourceTime:cash.day,quoteSource:"nse-cash-eod",stale:master.stale,quoteStatus:"available",catalogueAt:new Date(master.at).toISOString(),catalogueStale:master.stale};
       cache.set(scope,snapshot);degraded.delete(scope);retryAfter.delete(scope);return snapshot;
     }
     const quotes=await quoteRequest;
     // For a failed index feed, join the official currently published constituent list
     // to one dated cash-market report. Membership is not a historical as-of list.
     if(!quotes&&scope!=="ALL NSE"){
       const membership=await fetchIndexConstituents(fetcher,scope,now);
       if(membership){
         const report=await loadCashHeatmap(fetcher,membership.rows,now());
         if(previous&&now()-Date.parse(previous.retrievedAt)<MAX_AGE_MS&&(!report||(previous.quoteSource==="nse-cash-eod"&&previous.sourceTime&&previous.sourceTime>report.day)))throw Error("Keep previous usable quotes");
         const snapshot:HeatmapSnapshot={rows:joinListingCoverage(membership.rows,report?.rows??[]),scope,retrievedAt:new Date(now()).toISOString(),sourceTime:report?.day??null,quoteSource:report?"nse-cash-eod":"none",stale:false,quoteStatus:report?"available":"unavailable",catalogueAt:null,catalogueStale:false,membershipAt:membership.at};
         if(report){cache.set(scope,snapshot);degraded.delete(scope);retryAfter.delete(scope);}
         else{degraded.set(scope,snapshot);retryAfter.set(scope,now()+RETRY_MS);}
         return snapshot;
       }
     }
     if(!quotes||(master&&!joinListingCoverage(master.rows,quotes.rows).some(r=>r.change!==null))){
       if(previous&&now()-Date.parse(previous.retrievedAt)<MAX_AGE_MS)throw Error("Keep previous usable quotes");
       if(!master)throw Error("Quote source unavailable");
       const snapshot:HeatmapSnapshot={rows:joinListingCoverage(master.rows,[]),scope,retrievedAt:new Date(now()).toISOString(),sourceTime:null,quoteSource:"none",stale:master.stale,quoteStatus:"unavailable",catalogueAt:new Date(master.at).toISOString(),catalogueStale:master.stale};
       degraded.set(scope,snapshot);retryAfter.set(scope,now()+RETRY_MS);return snapshot;
     }
     const rows=master?joinListingCoverage(master.rows,quotes.rows):quotes.rows;
     if(!rows.some(r=>r.change!==null))throw Error("No matching usable quotes");
     const snapshot:HeatmapSnapshot={rows,scope,retrievedAt:new Date(now()).toISOString(),sourceTime:quotes.sourceTime,quoteSource:"nse-index",stale:!!master?.stale,quoteStatus:"available",catalogueAt:master?new Date(master.at).toISOString():null,catalogueStale:!!master?.stale};
     cache.set(scope,snapshot);degraded.delete(scope);retryAfter.delete(scope);return snapshot;
   }catch {
     retryAfter.set(scope,now()+RETRY_MS);
     if(previous&&now()-Date.parse(previous.retrievedAt)<MAX_AGE_MS)return {...previous,stale:true};
     throw Error("NSE index snapshot unavailable. Try again later.");
   }
 }
 return async function load(scope:string):Promise<HeatmapSnapshot>{
   const previous=cache.get(scope);
   if(previous&&now()-Date.parse(previous.retrievedAt)<FRESH_MS)return previous;
   if(now()<(retryAfter.get(scope)??0)){
     if(previous&&now()-Date.parse(previous.retrievedAt)<MAX_AGE_MS)return {...previous,stale:true};
     const fallback=degraded.get(scope);
     if(fallback&&now()-Date.parse(fallback.retrievedAt)<MAX_AGE_MS)return fallback;
     throw Error("NSE index snapshot unavailable. Try again later.");
   }
   if(!pending.has(scope))pending.set(scope,refresh(scope).finally(()=>pending.delete(scope)));
   return pending.get(scope)!;
 };
}
const loadHeatmap=createHeatmapLoader();
export default async function handler(req:ApiRequest,res:ApiResponse){
 res.setHeader("Cache-Control","no-store");
 if(req.method!=="GET")return res.status(405).json({error:"Use GET"});
 const scope=String(req.query.scope??"");
 if(scope!=="ALL NSE"&&!HEATMAP_SCOPES.some(s=>s===scope))return res.status(400).json({error:"Unsupported index"});
 if(req.query.summary!==undefined&&(req.query.summary!=="1"||scope!=="ALL NSE"))return res.status(400).json({error:"Unsupported summary scope"});
 try{const snapshot=await loadHeatmap(scope);return res.status(200).json(req.query.summary==="1"?summarizeMarketPulse(snapshot):snapshot);}
 catch{return res.status(503).json({error:"NSE index snapshot unavailable. Try again later."});}
}
