import type {ApiRequest,ApiResponse} from "../src/lib/api-types.js";
import {parseIpos} from "../src/lib/market-catalogue.js";
export default async function handler(req:ApiRequest,res:ApiResponse){
 if(req.method!=="GET")return res.status(405).json({error:"Use GET"});
 const url=process.env.IPO_RESEARCH_FEED_URL;
 if(!url)return res.status(503).json({error:"IPO research feed is not configured. No IPO or GMP values are available."});
 try{if(new URL(url).protocol!=="https:")throw Error("Invalid source");const response=await fetch(url,{signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error("Provider unavailable");const payload=await response.json();if(!Array.isArray(payload))throw Error("Invalid feed");return res.status(200).json({rows:parseIpos(payload),fetchedAt:new Date().toISOString(),source:"Configured IPO research feed"});}
 catch{return res.status(502).json({error:"IPO research feed unavailable. Retry later."});}
}
