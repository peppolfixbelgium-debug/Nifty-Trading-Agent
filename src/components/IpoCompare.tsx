import {useEffect,useMemo,useState} from "react";
import PremiumSelect from "./PremiumSelect";
import {activeComparableIpos,compareOffer,IPO_COMPARE_LIMIT,type ComparableIpo} from "../lib/ipo-comparison";
import {isIssueProfile,matchesIssueProfile,type IssueProfile} from "../lib/ipo-research";
import type {Ipo,PublicIpo} from "../lib/market-catalogue";

const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
type Result={profile:IssueProfile|null;state:"loading"|"ready"|"error"};
const key=(r:ComparableIpo)=>[r.slug,r.name,r.opens,r.closes].join("|");
function OfferColumn({issue,onOpen}:{issue:ComparableIpo;onOpen:()=>void}){
 const [result,setResult]=useState<Result>({profile:null,state:"loading"}),[retry,setRetry]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();setResult({profile:null,state:"loading"});
  fetch("/api/market-catalogue?"+new URLSearchParams({kind:"ipo",profile:issue.slug}),{signal:controller.signal}).then(async res=>{
   if(!res.ok)throw Error();const v:unknown=await res.json();if(!isIssueProfile(v)||!matchesIssueProfile(v,issue))throw Error();
   if(!controller.signal.aborted)setResult({profile:v,state:"ready"});
  }).catch(()=>{if(!controller.signal.aborted)setResult({profile:null,state:"error"});});
  return()=>controller.abort();
 },[issue.slug,issue.name,issue.opens,issue.closes,retry]);
 const metrics=compareOffer(issue,result.profile);
 return <article className="ipo-compare-card" aria-label={issue.name+" comparison"} aria-busy={result.state==="loading"}>
  <header><span className="ipo-status" data-status={issue.status.toLowerCase()}>{issue.status}</span><span className="v2-note-tag">{issue.board.toUpperCase()}</span><h3>{issue.name}</h3></header>
  <div className="ipo-compare-source" role="status"><strong>{result.state==="loading"?"Loading offer evidence…":result.state==="error"?"Offer record unavailable":result.profile?.prospectusParsed?"Prospectus fields reported":"Prospectus extraction unconfirmed"}</strong>{result.state==="error"?<button type="button" className="v2-outline" onClick={()=>setRetry(x=>x+1)}>Retry offer</button>:result.profile&&<small>Source update: {result.profile.updatedAt?new Date(result.profile.updatedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})+" IST":"Unavailable"}</small>}</div>
  <dl>{metrics.map(m=><div key={m.label}><dt>{m.label}</dt><dd data-missing={m.value==="Unavailable"}>{m.value}</dd>{m.note&&<small>{m.note}</small>}</div>)}</dl>
  <button type="button" className="v2-outline" onClick={onOpen}>Open full issue research ↗</button>
 </article>;
}
export default function IpoCompare({rows,onOpen}:{rows:readonly (Ipo|PublicIpo)[];onOpen:(r:PublicIpo)=>void}){
 const [open,setOpen]=useState(false),[ids,setIds]=useState<string[]>([]);
 const candidates=useMemo(()=>activeComparableIpos(rows,today()),[rows]);
 const selected=ids.flatMap(id=>{const r=candidates.find(c=>key(c)===id);return r?[r]:[];}).slice(0,IPO_COMPARE_LIMIT);
 function launch(){setIds(candidates.slice(0,2).map(key));setOpen(true);}
 return <section className="v2-breadth ipo-compare" aria-labelledby="ipo-compare-title">
  <header className="v2-breadth-header"><div><div className="section-kicker">RESEARCH / SIDE BY SIDE</div><h2 id="ipo-compare-title">Compare active IPOs</h2><p>Compare current offer terms, reported financials and source coverage. No winner score is produced.</p></div><button className="v2-outline" type="button" aria-expanded={open} disabled={!open&&candidates.length<2} onClick={()=>open?setOpen(false):launch()}>{open?"Close comparison":"Compare issues ↗"}</button></header>
  {!open&&<p className="ipo-compare-caption">{candidates.length>=2?candidates.length+" eligible active source records · choose up to three": "At least two distinct active issue records are required."}</p>}
  {open&&<><div className="ipo-compare-selects">{Array.from({length:IPO_COMPARE_LIMIT},(_,i)=><div key={i}><label>Issue {i+1}{i===2?" (optional)":""}</label><PremiumSelect ariaLabel={"Compare issue "+(i+1)} value={ids[i]??""} onChange={v=>setIds(prev=>Array.from({length:IPO_COMPARE_LIMIT},(_,j)=>j===i?v:prev[j]??""))} options={[{value:"",label:"Choose an issue"},...candidates.map(r=>({value:key(r),label:r.name,hint:r.board+" · "+r.opens+" – "+r.closes,disabled:ids.some((id,j)=>id===key(r)&&j!==i)}))]}/></div>)}</div>
   {selected.length<2&&<p role="status" className="v2-heatmap-empty">Select at least two active issues to compare. Expired or changed source identities are excluded.</p>}
   {selected.length>=2&&<div className="ipo-compare-grid" data-count={selected.length}>{selected.map(r=><OfferColumn key={key(r)} issue={r} onOpen={()=>onOpen(r)}/>)}</div>}
   <p className="ipo-compare-caption">Financial reporting periods are not verified; values are not necessarily comparable. GMP is unofficial. Missing fields are not negative scores. Consult the original offer documents.</p>
  </>}
 </section>;
}
