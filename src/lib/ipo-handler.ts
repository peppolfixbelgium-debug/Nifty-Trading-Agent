import {parseSubscription,validIssueSlug,parseIssueProfile} from "./ipo-research.js";
import type {ApiRequest,ApiResponse} from "./api-types.js";
import {parseIpos,parsePublicIpoIndex,parseGmpSample,classifyIpoWindow,attachGmpSample,isCurrentGmpSample} from "./market-catalogue.js";
let cache:{payload:unknown;at:number}|null=null;
let pending:Promise<unknown>|null=null;
async function json(url:string){const r=await fetch(url,{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error("Provider unavailable");return r.json();}
async function load(){
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const override=process.env.IPO_RESEARCH_FEED_URL;
 if(override){if(new URL(override).protocol!=="https:")throw Error("Invalid source");const payload=await json(override);if(!Array.isArray(payload))throw Error("Invalid feed");return {rows:parseIpos(payload).map(issue=>({...issue,status:classifyIpoWindow(issue.opens,issue.closes,today),board:"Unclassified",subscription:null,priceBand:issue.priceHigh===null?null:issue.priceLow===null?`₹${issue.priceHigh}`:`₹${issue.priceLow} – ₹${issue.priceHigh}`})),fetchedAt:new Date().toISOString(),source:"Configured IPO research feed"};}
 const [index,gmp]=await Promise.allSettled([
  json("https://ipos.markets/data/issues_index.json").then(data=>parsePublicIpoIndex(data,today)),
  json("https://gmptoday.in/api/gmp.json").then(parseGmpSample)
 ]);
 if(index.status==="rejected"&&gmp.status==="rejected")throw Error("Both public feeds unavailable");
 const sample=gmp.status==="fulfilled"?gmp.value:null;
 const program=index.status==="fulfilled"?index.value:[];
 const rows=sample?attachGmpSample(program,sample):program;
 return {rows,fetchedAt:new Date().toISOString(),source:"ipos.markets · curated exchange data",indexUnavailable:index.status==="rejected",gmpSample:sample,gmpUnavailable:gmp.status==="rejected",gmpSampleCurrent:sample?isCurrentGmpSample(sample):false};
}
export default async function handler(req:ApiRequest,res:ApiResponse){
 if(req.method!=="GET")return res.status(405).json({error:"Use GET"});
 if(req.query.profile!==undefined){
 const slug=req.query.profile;if(!validIssueSlug(slug))return res.status(400).json({error:"Invalid issue identifier"});
 try{const data=await json("https://ipos.markets/data/issue/"+encodeURIComponent(slug)+".json");const result=parseIssueProfile(data,slug);res.setHeader("Cache-Control","public, s-maxage=300");return res.status(200).json(result);}catch{return res.status(502).json({error:"Offer research record unavailable or identity could not be verified."});}
 }
 if(req.query.issue!==undefined){
 const slug=req.query.issue;if(!validIssueSlug(slug))return res.status(400).json({error:"Invalid issue identifier"});
 try{const data=await json("https://ipos.markets/api/v1/subscription?symbol="+encodeURIComponent(slug));const result=parseSubscription(data,slug);res.setHeader("Cache-Control","public, s-maxage=300");return res.status(200).json(result);}catch{return res.status(502).json({error:"Subscription book unavailable for this issue."});}
 }
 try{
  if(!cache||Date.now()-cache.at>300000){if(!pending)pending=load().then(payload=>{cache={payload,at:Date.now()};return payload;}).finally(()=>{pending=null;});await pending;}
  res.setHeader("Cache-Control","public, s-maxage=300, stale-while-revalidate=60");
  return res.status(200).json(cache!.payload);
 }catch{return res.status(502).json({error:"Public IPO research sources unavailable. Retry later."});}
}

