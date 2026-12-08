import indexHeatmap from "../src/lib/index-heatmap-handler.js";
import ipoHandler from "../src/lib/ipo-handler.js";
import type {ApiRequest,ApiResponse} from "../src/lib/api-types.js";
import {parseNseListings,searchListings,type Listing} from "../src/lib/market-catalogue.js";
let cache:{rows:Listing[];at:number}|null=null;
export default async function handler(req:ApiRequest,res:ApiResponse){
 if(req.query.kind==="ipo")return ipoHandler(req,res);
 if(req.query.kind==="heatmap")return indexHeatmap(req,res);
 if(req.method!=="GET")return res.status(405).json({error:"Use GET"});
 const q=typeof req.query.q==="string"?req.query.q.slice(0,100):"";
 const page=Math.max(1,Math.min(10000,Number(req.query.page)||1));
 try{
  if(!cache||Date.now()-cache.at>3600000){
   const response=await fetch("https://archives.nseindia.com/content/equities/EQUITY_L.csv",{signal:AbortSignal.timeout(10000)});
   if(!response.ok)throw Error("NSE catalogue unavailable");
   const rows=parseNseListings(await response.text());if(!rows.length)throw Error("Invalid catalogue");
   cache={rows,at:Date.now()};
  }
  return res.status(200).json({...searchListings(cache.rows,q,Math.floor(page)),universeSize:cache.rows.length,asOf:new Date(cache.at).toISOString(),source:"NSE equity listing file",stale:false});
 }catch{
  if(cache)return res.status(200).json({...searchListings(cache.rows,q,Math.floor(page)),universeSize:cache.rows.length,asOf:new Date(cache.at).toISOString(),source:"NSE equity listing file",stale:true});
  return res.status(503).json({error:"NSE listing file unavailable. Retry later."});
 }
}
