import type {ApiRequest,ApiResponse} from "./api-types.js";
import {HEATMAP_SCOPES,parseIndexHeatmap,joinListingCoverage} from "./index-heatmap.js";
import {parseNseListings} from "./market-catalogue.js";
const cache=new Map<string,{rows:ReturnType<typeof parseIndexHeatmap>;retrievedAt:string;sourceTime:string|null}>();
export default async function handler(req:ApiRequest,res:ApiResponse){
 if(req.method!=="GET")return res.status(405).json({error:"Use GET"});
 const scope=String(req.query.scope??"");
 if(scope!=="ALL NSE"&&!HEATMAP_SCOPES.some(s=>s===scope))return res.status(400).json({error:"Unsupported index"});
 const previous=cache.get(scope);
 if(previous&&Date.now()-Date.parse(previous.retrievedAt)<120000)return res.status(200).json({...previous,scope,stale:false});
 try{
 const url=new URL("https://www.nseindia.com/api/equity-stockIndices");url.searchParams.set("index",scope==="ALL NSE"?"NIFTY TOTAL MARKET":scope);
 const response=await fetch(url,{headers:{accept:"application/json",referer:"https://www.nseindia.com/"},signal:AbortSignal.timeout(10000)}).catch(()=>null);
 let payload:any={};let rows:ReturnType<typeof parseIndexHeatmap>=[];
 if(response?.ok){try{payload=await response.json();rows=parseIndexHeatmap(payload,scope==="ALL NSE"?"NIFTY TOTAL MARKET":scope);}catch{if(scope!=="ALL NSE")throw Error("Invalid index snapshot");}}
 if(scope==="ALL NSE"){const listing=await fetch("https://archives.nseindia.com/content/equities/EQUITY_L.csv",{signal:AbortSignal.timeout(10000)});if(!listing.ok)throw Error("Listing source unavailable");const master=parseNseListings(await listing.text());if(!master.length)throw Error("Empty listing source");rows=joinListingCoverage(master,rows);}
 if(!rows.length)throw Error("Empty index");
 const snapshot={rows,retrievedAt:new Date().toISOString(),sourceTime:typeof payload.timestamp==="string"?payload.timestamp:null};cache.set(scope,snapshot);
 return res.status(200).json({...snapshot,scope,stale:false});
 }catch{return previous?res.status(200).json({...previous,scope,stale:true}):res.status(503).json({error:"NSE index snapshot unavailable. Try again later."});}
}
