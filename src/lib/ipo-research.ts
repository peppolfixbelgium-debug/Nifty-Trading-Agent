const number=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)&&v>=0?v:null;
export function parseSubscription(input:unknown,slug:string){
 const r=input as Record<string,any>;
 if(!r||r.slug!==slug||typeof r.name!=="string")throw Error("Issue identity mismatch");
 const pending=r.subscription_pending===true||r.bse_exchange_only===true;
 const basis=!pending&&["exact","lower_bound","bids_only"].includes(r.basis)?r.basis:"unknown";
 return {name:r.name,pending,exchangeOnly:r.bse_exchange_only===true,basis,total:basis==="exact"?number(r.total_times):basis==="lower_bound"?number(r.lower_bound_times):null,
 asOf:typeof r.as_of==="string"&&Number.isFinite(Date.parse(r.as_of))?r.as_of:null,venue:typeof r.venue==="string"?r.venue:null,final:r.final===true,
 bid:number(r.total_bid),offered:number(r.total_offered),
 categories:["QIB","NII","RII","EMP","PH","SH"].map(code=>({code,times:number(r.categories?.[code]?.times),bid:number(r.categories?.[code]?.bid),offered:number(r.categories?.[code]?.offered),applications:number(r.categories?.[code]?.applications)})).filter(c=>Object.values(c).slice(1).some(v=>v!==null))};
}
export const validIssueSlug=(v:unknown):v is string=>typeof v==="string"&&/^[a-z0-9][a-z0-9-]{0,149}$/.test(v);


const signed=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?v:null;
const positive=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)&&v>0?v:null;
const clean=(v:unknown,max=300)=>typeof v==="string"&&v.trim()&&v.length<=max?v.trim():null;
const day=(v:unknown)=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v?v:null;
const instant=(v:unknown)=>typeof v==="string"&&Number.isFinite(Date.parse(v))?v:null;
const officialHosts=new Set(["www.sebi.gov.in","sebi.gov.in","www.nseindia.com","nseindia.com","archives.nseindia.com","www.bseindia.com","bseindia.com"]);
function officialDocument(value:unknown){
 if(typeof value!=="string"||value.length>1500)return null;
 try{const u=new URL(value);return u.protocol==="https:"&&officialHosts.has(u.hostname)&&!u.username&&!u.password&&!u.port?u.href:null;}catch{return null;}
}
export function parseIssueProfile(input:unknown,slug:string){
 const r=input as Record<string,any>;
 if(!r||!validIssueSlug(slug)||r.slug!==slug||(r.offer_type!=null&&r.offer_type!=="ipo")||!clean(r.display))throw Error("Issue identity mismatch");
 const opens=day(r.open_date),closes=day(r.close_date),listing=day(r.listing_date);
 if(!opens||!closes||opens>closes||(listing&&listing<closes))throw Error("Contradictory offer dates");
 const band=r.price_band;
 let low=positive(band?.min),high=positive(band?.max);
 if(low!==null&&high!==null&&low>high){low=null;high=null;}
 // Some live records expose only the source's numeric range as text.
 if(low===null&&high===null&&typeof band?.raw==="string"){
   const match=/^\s*(\d+(?:\.\d{1,2})?)\s*(?:[-–]\s*(\d+(?:\.\d{1,2})?))?\s*$/.exec(band.raw);
   if(match){const a=Number(match[1]),b=Number(match[2]??match[1]);if(a>0&&b>=a){low=a;high=b;}}
 }
 const lot=Number.isSafeInteger(r.lot_size)&&r.lot_size>0?r.lot_size:null;
 const lotValue=lot!==null&&high!==null&&Number.isFinite(lot*high)?Math.round(lot*high*100)/100:null;
 const documents=Object.entries({rhp:"Red herring prospectus",rhp_detail:"SEBI RHP filing",drhp_detail:"SEBI draft prospectus",prospectus_detail:"SEBI final prospectus",anchor:"Anchor allocation"}).flatMap(([key,label])=>{
   const url=officialDocument(r.documents?.[key]);return url?[{label,url}]:[];
 });
 const objects=Array.isArray(r.objects)?r.objects.slice(0,20).flatMap((o: any)=>{const purpose=clean(o?.purpose,1500);return purpose?[{purpose,amountCr:number(o.amount_cr)}]:[];}):[];
 return {slug,name:clean(r.display)!,opens,closes,listing,allotment:day(r.allotment_date),updatedAt:instant(r.updated),board:clean(r.board),
   sector:clean(r.sector),registrar:clean(r.registrar),managers:Array.isArray(r.lead_managers)?r.lead_managers.slice(0,12).flatMap((v:unknown)=>clean(v)?[clean(v)!]:[]):[],
   priceLow:low,priceHigh:high,lotSize:lot,lotValue,issueSizeCr:number(r.issue_size_cr),sizeEstimated:r.issue_size_est===true,freshCr:number(r.fresh_cr),ofsCr:number(r.ofs_cr),
   prospectusParsed:r.rhp_parsed===true,financials:{revenueCr:number(r.fin_revenue_cr),profitCr:signed(r.fin_pat_cr),eps:signed(r.fin_eps),netWorthCr:signed(r.fin_networth_cr),borrowingsCr:number(r.fin_borrowings_cr),margin:signed(r.fin_net_margin),pe:positive(r.pe_at_issue)},
   objects,documents};
}
export type IssueProfile=ReturnType<typeof parseIssueProfile>;
export function matchesIssueProfile(profile:IssueProfile,issue:{name:string;opens:string;closes:string;slug?:string}){
 return profile.slug===issue.slug&&profile.name.trim().toLowerCase()===issue.name.trim().toLowerCase()&&profile.opens===issue.opens&&profile.closes===issue.closes;
}
export function isIssueProfile(value:unknown):value is IssueProfile{
 if(!value||typeof value!=="object")return false;
 const p=value as IssueProfile;
 const nullableNumber=(v:unknown)=>v===null||(typeof v==="number"&&Number.isFinite(v));
 const nullableText=(v:unknown)=>v===null||typeof v==="string";
 return validIssueSlug(p.slug)&&!!clean(p.name)&&!!day(p.opens)&&!!day(p.closes)&&p.opens<=p.closes&&
   (p.listing===null||!!day(p.listing)&&p.listing>=p.closes)&&(p.allotment===null||!!day(p.allotment))&&(p.updatedAt===null||!!instant(p.updatedAt))&&
   [p.board,p.sector,p.registrar].every(nullableText)&&Array.isArray(p.managers)&&p.managers.every(v=>typeof v==="string")&&
   [p.priceLow,p.priceHigh,p.lotSize,p.lotValue,p.issueSizeCr,p.freshCr,p.ofsCr].every(nullableNumber)&&
   typeof p.sizeEstimated==="boolean"&&typeof p.prospectusParsed==="boolean"&&!!p.financials&&
   [p.financials.revenueCr,p.financials.profitCr,p.financials.eps,p.financials.netWorthCr,p.financials.borrowingsCr,p.financials.margin,p.financials.pe].every(nullableNumber)&&
   Array.isArray(p.objects)&&p.objects.every(o=>o&&typeof o.purpose==="string"&&nullableNumber(o.amountCr))&&
   Array.isArray(p.documents)&&p.documents.every(d=>d&&typeof d.label==="string"&&officialDocument(d.url)!==null);
}
