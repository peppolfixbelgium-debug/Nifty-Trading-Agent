import sectorOverview from "../src/lib/sector-overview-handler.js";
import indexHeatmap from "../src/lib/index-heatmap-handler.js";
import ipoHandler from "../src/lib/ipo-handler.js";
import type {ApiRequest,ApiResponse} from "../src/lib/api-types.js";
import {searchListings} from "../src/lib/market-catalogue.js";
import {getNseCatalogue} from "../src/lib/nse-catalogue-source.js";
export default async function handler(req:ApiRequest,res:ApiResponse){
 if(req.query.kind==="ipo")return ipoHandler(req,res);
 if(req.query.kind==="heatmap")return indexHeatmap(req,res);
 if(req.query.kind==="sectors")return sectorOverview(req,res);
 if(req.method!=="GET")return res.status(405).json({error:"Use GET"});
 const q=typeof req.query.q==="string"?req.query.q.slice(0,100):"";
 const page=Math.max(1,Math.min(10000,Number(req.query.page)||1));
 try{
  const snapshot=await getNseCatalogue();
  return res.status(200).json({...searchListings(snapshot.rows,q,Math.floor(page)),universeSize:snapshot.rows.length,asOf:new Date(snapshot.at).toISOString(),source:"NSE equity listing file",stale:snapshot.stale});
 }catch{
  return res.status(503).json({error:"NSE listing file unavailable. Retry later."});
 }
}
