import type {ApiRequest,ApiResponse} from "./api-types.js";
import {fetchIndexConstituents} from "./index-constituents.js";
import {loadCashHeatmap} from "./cash-heatmap.js";
import {SECTOR_SCOPES,summarizeSector,type SectorOverview} from "./sector-overview.js";
import type {Listing} from "./market-catalogue.js";

export function createSectorOverviewLoader(fetcher:typeof fetch=fetch,now=Date.now){
 let cache:SectorOverview|null=null,pending:Promise<SectorOverview>|null=null,retryAfter=0;
 async function refresh():Promise<SectorOverview>{
  const memberships=await Promise.all(SECTOR_SCOPES.map(scope=>fetchIndexConstituents(fetcher,scope,now)));
  // Shared symbols may occur in multiple indices. Conflicting series are excluded rather than joined incorrectly.
  const union=new Map<string,Listing>(),conflicts=new Set<string>();
  for(const membership of memberships)for(const member of membership?.rows??[]){
   if(union.has(member.symbol)&&union.get(member.symbol)!.series!==member.series)conflicts.add(member.symbol);
   union.set(member.symbol,member);
  }
  for(const symbol of conflicts)union.delete(symbol);
  const report=union.size?await loadCashHeatmap(fetcher,[...union.values()],now()):null;
  const result:SectorOverview={session:report?.day??null,retrievedAt:new Date(now()).toISOString(),stale:false,rows:SECTOR_SCOPES.map((scope,i)=>summarizeSector(scope,memberships[i],report?.rows??[]))};
  const complete=result.rows.every(r=>r.mean!==null);
  // Keep the entire previously comparable session, never combine a previous sector with a new session.
  if(cache&&now()-Date.parse(cache.retrievedAt)<24*60*60_000&&(!complete||(cache.session!==null&&result.session!==null&&result.session<cache.session))){retryAfter=now()+30_000;return {...cache,stale:true};}
  if(complete){cache=result;retryAfter=0;}
  else{retryAfter=now()+30_000;}
  return result;
 }
 let latest:SectorOverview|null=null;
 return async function load(){
  if(latest&&now()<(retryAfter||Date.parse(latest.retrievedAt)+120_000))return latest;
  if(!pending)pending=refresh().then(v=>{latest=v;return v;}).finally(()=>pending=null);
  return pending;
 };
}
const load=createSectorOverviewLoader();
export default async function handler(req:ApiRequest,res:ApiResponse){
 res.setHeader("Cache-Control","no-store");
 if(req.method!=="GET")return res.status(405).json({error:"Use GET"});
 try{return res.status(200).json(await load());}catch{return res.status(503).json({error:"Sector comparison unavailable. Try again later."});}
}
