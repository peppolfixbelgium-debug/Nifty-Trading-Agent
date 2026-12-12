import {validIssueSlug,matchesIssueProfile,type IssueProfile} from "./ipo-research.js";
import {currentCalendarGmp,isCurrentGmpSample,type Ipo,type PublicIpo} from "./market-catalogue.js";
export const IPO_COMPARE_LIMIT=3;
export type ComparableIpo=PublicIpo & {slug:string};
const validDay=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export function activeComparableIpos(rows:readonly (Ipo|PublicIpo)[],today:string):ComparableIpo[]{
 const counts=new Map<string,number>();
 for(const r of rows)if("slug" in r&&validIssueSlug(r.slug))counts.set(r.slug,(counts.get(r.slug)??0)+1);
 return rows.filter((r):r is ComparableIpo=>"slug" in r&&validIssueSlug(r.slug)&&counts.get(r.slug)===1&&"status" in r&&typeof r.board==="string"&&"priceBand" in r&&"subscription" in r&&["Open","Upcoming"].includes(r.status)&&validDay(r.opens)&&validDay(r.closes)&&r.opens<=r.closes&&r.closes>=today&&typeof r.name==="string"&&!!r.name.trim());
}
export type CompareMetric={label:string;value:string;note?:string};
const num=(n:number|null|undefined,unit="")=>typeof n==="number"&&Number.isFinite(n)?n.toLocaleString("en-IN",{maximumFractionDigits:2})+unit:"Unavailable";
const displayDay=(v:string)=>new Date(v+"T00:00:00Z").toLocaleDateString("en-IN",{timeZone:"UTC",day:"numeric",month:"short",year:"numeric"});
const money=(n:number|null|undefined,unit="")=>typeof n==="number"&&Number.isFinite(n)?"₹"+num(n,unit):"Unavailable";
export function compareOffer(issue:ComparableIpo,profile:IssueProfile|null,now=Date.now()):CompareMetric[]{
 profile=profile&&matchesIssueProfile(profile,issue)?profile:null;
 const f=profile?.financials;const gmp=currentCalendarGmp(issue,now);
 const validGmp=typeof gmp.gmp==="number"&&Number.isFinite(gmp.gmp)&&!!gmp.gmpSource&&!!gmp.gmpAsOf&&isCurrentGmpSample({asOf:gmp.gmpAsOf},now);
 const band=profile?.priceHigh!=null?(profile.priceLow!=null&&profile.priceLow!==profile.priceHigh?money(profile.priceLow)+" – "+money(profile.priceHigh):money(profile.priceHigh)):issue.priceBand||"Unavailable";
 return [
  {label:"Offer window",value:displayDay(issue.opens)+" – "+displayDay(issue.closes)},
  {label:"Price band",value:band,note:profile?.priceHigh!=null?"Offer record":"Calendar report"},
  {label:"Shares per lot",value:num(profile?.lotSize)},
  {label:"One lot at upper band",value:money(profile?.lotValue),note:"Arithmetic, not minimum application"},
  {label:"Total issue size",value:money(profile?.issueSizeCr," Cr"),note:profile?.sizeEstimated&&profile.issueSizeCr!==null?"Source estimate":undefined},
  {label:"Fresh issue",value:money(profile?.freshCr," Cr")},
  {label:"Offer for sale",value:money(profile?.ofsCr," Cr")},
  {label:"Reported subscription",value:num(issue.subscription,"×"),note:"Calendar report; not a consolidated live book"},
  {label:"Unofficial GMP",value:validGmp?money(gmp.gmp):"Unavailable",note:validGmp?gmp.gmpSource+" · "+new Date(gmp.gmpAsOf!).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",year:"numeric",hour:"numeric",minute:"2-digit"})+" IST":undefined},
  {label:"Reported revenue",value:money(f?.revenueCr," Cr")},
  {label:"Reported profit after tax",value:money(f?.profitCr," Cr")},
  {label:"Reported borrowings",value:money(f?.borrowingsCr," Cr")},
  {label:"P/E at issue",value:num(f?.pe,"×")},
  {label:"Official offer links",value:profile?num(profile.documents.length):"Unavailable"}
 ];
}
