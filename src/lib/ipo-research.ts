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
