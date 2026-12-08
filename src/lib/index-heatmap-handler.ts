import type {ApiRequest,ApiResponse} from "./api-types.js";
import {HEATMAP_SCOPES,parseIndexHeatmap} from "./index-heatmap.js";
const cache=new Map<string,{rows:ReturnType<typeof parseIndexHeatmap>;retrievedAt:string;sourceTime:string|null}>();
export default async function handler(req:ApiRequest,res:ApiResponse){
 if(req.method!=="GET")return res.status(405).json({error:"Use GET"});
 const scope=String(req.query.scope??"");
 if(!HEATMAP_SCOPES.some(s=>s===scope))return res.status(400).json({error:"Unsupported index"});
 const previous=cache.get(scope);
 if(previous&&Date.now()-Date.parse(previous.retrievedAt)<120000)return res.status(200).json({...previous,scope,stale:false});
 try{
 const url=new URL("https://www.nseindia.com/api/equity-stockIndices");url.searchParams.set("index",scope);
 const response=await fetch(url,{headers:{accept:"application/json",referer:"https://www.nseindia.com/"},signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error("Provider unavailable");
 const payload=await response.json();const rows=parseIndexHeatmap(payload,scope);if(!rows.length)throw Error("Empty index");
 const snapshot={rows,retrievedAt:new Date().toISOString(),sourceTime:typeof payload.timestamp==="string"?payload.timestamp:null};cache.set(scope,snapshot);
 return res.status(200).json({...snapshot,scope,stale:false});
 }catch{return previous?res.status(200).json({...previous,scope,stale:true}):res.status(503).json({error:"NSE index snapshot unavailable. Try again later."});}
}
