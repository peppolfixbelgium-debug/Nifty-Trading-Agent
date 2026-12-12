import {useEffect,useState} from "react";
import {isIssueProfile,matchesIssueProfile,type IssueProfile} from "../lib/ipo-research";
import type {Ipo,PublicIpo} from "../lib/market-catalogue";
import {curatedIpo} from "../lib/ipo-curated-data";
import IpoCompanyPerformance from "./IpoCompanyPerformance";
const fmt=(n:number|null,unit="")=>n===null?"Unavailable":n.toLocaleString("en-IN",{maximumFractionDigits:2})+unit;
const money=(n:number|null)=>n===null?"Unavailable":"₹"+fmt(n);
const crore=(n:number|null)=>n===null?"Unavailable":money(n)+" Cr";
type Props={issue:Ipo|PublicIpo;slug:string|null};
export default function IpoOfferProfile({issue,slug}:Props){
 const [profile,setProfile]=useState<IssueProfile|null>(null),[busy,setBusy]=useState(!!slug),[error,setError]=useState(""),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
   setProfile(null);setError("");setBusy(!!slug);if(!slug)return;
   const controller=new AbortController();
   fetch("/api/market-catalogue?"+new URLSearchParams({kind:"ipo",profile:slug}),{signal:controller.signal}).then(async res=>{
     if(!res.ok)throw Error("Offer research record unavailable. Try again.");
     const data:unknown=await res.json();
     if(!isIssueProfile(data))throw Error("Invalid offer research response.");
     if(!matchesIssueProfile(data,{...issue,slug}))throw Error("Offer details do not match the calendar identity and dates.");
     if(!controller.signal.aborted)setProfile(data);
   }).catch(e=>{if(!controller.signal.aborted)setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setBusy(false);});
   return()=>controller.abort();
 },[slug,issue,attempt]);
 const financials=profile?.financials;
 const metrics=(financials?[["Revenue",financials.revenueCr,crore(financials.revenueCr)],["Profit after tax",financials.profitCr,crore(financials.profitCr)],["Net worth",financials.netWorthCr,crore(financials.netWorthCr)],["Borrowings",financials.borrowingsCr,crore(financials.borrowingsCr)],["Earnings per share",financials.eps,money(financials.eps)],["Net margin",financials.margin,fmt(financials.margin,"%")],["P/E at issue",financials.pe,fmt(financials.pe,"×")]]:[]).filter(([,raw])=>raw!==null).map(([label,,value])=>[label,value] as [string,string]);
 const offerFields=profile?([["Offer price",profile.priceHigh,profile.priceLow!==null&&profile.priceHigh!==null&&profile.priceLow!==profile.priceHigh?money(profile.priceLow)+" – "+money(profile.priceHigh):money(profile.priceHigh)],["Shares per lot",profile.lotSize,fmt(profile.lotSize)],["One lot at upper band",profile.lotValue,money(profile.lotValue)],["Issue size",profile.issueSizeCr,crore(profile.issueSizeCr)+(profile.sizeEstimated&&profile.issueSizeCr!==null?" (estimate)":"")],["Fresh issue",profile.freshCr,crore(profile.freshCr)],["Offer for sale",profile.ofsCr,crore(profile.ofsCr)]] as [string,number|null,string][]):[];
 const missingOffer=offerFields.filter(([,raw])=>raw===null).map(([label])=>label.toLowerCase());
 const detailFields=profile?([["Sector",profile.sector],["Indicative allotment date",profile.allotment],["Registrar",profile.registrar],["Lead managers",profile.managers.join(", ")||null]] as [string,string|null][]):[];
 const missingDetails=detailFields.filter(([,v])=>!v).map(([label])=>label.toLowerCase());
 return <section className="ipo-research-panel ipo-offer-panel" aria-labelledby="ipo-offer-title">
   <div className="ipo-panel-heading"><h2 id="ipo-offer-title">Offer & financial intelligence</h2>{slug&&<button className="v2-outline" disabled={busy} onClick={()=>setAttempt(a=>a+1)}>Refresh offer</button>}</div>
   <p>Source: ipos.markets, curated exchange and filing data. Figures are reported, not independently audited here.</p>
   {(()=>{const curated=curatedIpo(slug);return curated?<IpoCompanyPerformance curated={curated} board={"board" in issue?issue.board:"mainboard"} allotment={profile?.allotment??null} listing={profile?.listing??("listingDate" in issue?issue.listingDate??null:null)}/>:<p className="ipo-not-yet">Company performance not curated yet for this issue. Three-year financials are added by hand from the abridged prospectus once the document is verified; until then, read the prospectus linked below rather than relying on a single-period snapshot.</p>;})()}
   {busy&&<div className="v2-heatmap-empty" role="status">Loading offer research…</div>}
   {error&&<p className="inline-warning" role="alert">{error}</p>}
   {!slug&&<p>No verified issue identifier for offer research.</p>}
   {profile&&<>
     <div className="ipo-profile-source"><strong>{profile.prospectusParsed?"Prospectus-derived fields reported":"Prospectus extraction not confirmed"}</strong>{profile.updatedAt&&<span>Source record updated: {new Date(profile.updatedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</span>}</div>
     <div className="ipo-profile-metrics">{offerFields.filter(([,raw])=>raw!==null).map(([label,,value])=><div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>{missingOffer.length>0&&<p className="ipo-not-yet">Not published in the source record yet: {missingOffer.join(", ")}. Price band, lot size and issue structure are usually confirmed in the final prospectus shortly before the issue opens.</p>}
     <p>One-lot value is arithmetic only, not the minimum application amount; category and exchange rules may require more lots.</p>
     <dl className="ipo-profile-details">{detailFields.filter(([,v])=>v).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>{missingDetails.length>0&&<p className="ipo-not-yet">Not in the source record yet: {missingDetails.join(", ")}. Allotment dates are indicative and are normally confirmed after the issue closes.</p>}
     {!curatedIpo(slug)&&<><h3>Reported financial snapshot</h3>
     {financials&&Object.values(financials).some(v=>v!==null)?<><p>Reporting period is not verified by this feed; no growth trend or peer valuation comparison is inferred.</p><div className="ipo-profile-metrics">{metrics.map(([label,value])=><div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div></>:<p className="v2-heatmap-empty">No financial snapshot in this source record yet. The prospectus financials are the authoritative version — check the original document below.</p>}
     </>}<h3>Use of proceeds</h3>
     {profile.objects.length?<ul className="ipo-proceeds">{profile.objects.map((o,i)=><li key={i}><span>{o.purpose}</span><strong>{crore(o.amountCr)}</strong></li>)}</ul>:<p>Not reported in this source record.</p>}
     <h3>Offer documents</h3>
     {profile.documents.length?<div className="ipo-document-links">{profile.documents.map(d=><a key={d.url+d.label} href={d.url} target="_blank" rel="noreferrer">{d.label} ↗</a>)}</div>:<p>No verified official document links found in the issue record.</p>}
   </>}
   <p>Check the original prospectus for risks, cash flow, debt, related parties and the actual application conditions before drawing conclusions.</p>
   <div className="ipo-document-links">{slug&&<a href={"https://ipos.markets/ipo/"+slug} target="_blank" rel="noreferrer">Company issue source ↗</a>}<a href="https://www.sebi.gov.in/filings/public-issues.html" target="_blank" rel="noreferrer">SEBI public issue filings ↗</a></div>
 </section>;
}
