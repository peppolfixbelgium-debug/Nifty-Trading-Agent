import {useEffect,useMemo,useState} from "react";
import PremiumSelect from "./PremiumSelect";
import {activeComparableIpos,compareOffer,IPO_COMPARE_LIMIT,type ComparableIpo} from "../lib/ipo-comparison";
import {isIssueProfile,matchesIssueProfile,type IssueProfile} from "../lib/ipo-research";
import type {Ipo,PublicIpo} from "../lib/market-catalogue";

const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
type Result={profile:IssueProfile|null;state:"loading"|"ready"|"error"};
const loading:Result={profile:null,state:"loading"};
const key=(r:ComparableIpo)=>[r.slug,r.name,r.opens,r.closes].join("|");
function useOfferProfile(issue:ComparableIpo|undefined){
 const identity=issue?key(issue):"";
 const [stored,setStored]=useState<{identity:string;revision:number;result:Result}|null>(null),[revision,setRevision]=useState(0);
 useEffect(()=>{
  if(!issue){setStored(null);return;}
  const controller=new AbortController();
  fetch("/api/market-catalogue?"+new URLSearchParams({kind:"ipo",profile:issue.slug}),{signal:controller.signal}).then(async res=>{
   if(!res.ok)throw Error();const v:unknown=await res.json();if(!isIssueProfile(v)||!matchesIssueProfile(v,issue))throw Error();
   if(!controller.signal.aborted)setStored({identity,revision,result:{profile:v,state:"ready"}});
  }).catch(()=>{if(!controller.signal.aborted)setStored({identity,revision,result:{profile:null,state:"error"}});});
  return()=>controller.abort();
 },[identity,revision]);
 return {result:stored?.identity===identity&&stored.revision===revision?stored.result:loading,retry:()=>setRevision(x=>x+1)};
}
function ComparisonMatrix({slots,onOpen}:{slots:(ComparableIpo|undefined)[];onOpen:(r:PublicIpo)=>void}){
 const profiles=[useOfferProfile(slots[0]),useOfferProfile(slots[1]),useOfferProfile(slots[2])];
 const columns=slots.flatMap((issue,i)=>issue?[{issue,...profiles[i],metrics:compareOffer(issue,profiles[i].result.profile)}]:[]);
 if(columns.length<2)return <p role="status" className="v2-heatmap-empty">Select at least two active issues to compare. Expired or changed source identities are excluded.</p>;
 const groups=[{title:"Offer terms",start:0,end:7},{title:"Demand & sentiment",start:7,end:9},{title:"Financial & filing evidence",start:9,end:14}];
 return <table className="ipo-compare-matrix" aria-label="Active IPO offer comparison" data-count={columns.length} role="table">
  <thead role="rowgroup"><tr role="row">
   <th scope="col" role="columnheader" className="ipo-matrix-axis">Research metric</th>
   {columns.map(({issue})=><th key={key(issue)} scope="col" role="columnheader" className="ipo-matrix-company">
    <span className="ipo-status" data-status={issue.status.toLowerCase()}>{issue.status}</span>
    <strong>{issue.name}</strong><small>{issue.board.toUpperCase()}</small>
   </th>)}
  </tr></thead>
  <tbody role="rowgroup">
   <tr role="row"><th scope="row" role="rowheader">Offer evidence</th>{columns.map(({issue,result,retry})=><td key={key(issue)} role="cell" aria-busy={result.state==="loading"}>
    <div className="ipo-matrix-source" role="status">
     <strong data-state={result.state}>{result.state==="loading"?"Loading offer evidence…":result.state==="error"?"Offer record unavailable":result.profile?.prospectusParsed?"Prospectus fields reported":"Prospectus extraction unconfirmed"}</strong>
     {result.state==="error"?<button type="button" className="v2-outline ipo-matrix-action" aria-label={"Retry offer for "+issue.name} onClick={retry}>Retry offer</button>:result.profile&&<small>Source update: {result.profile.updatedAt?new Date(result.profile.updatedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",year:"numeric",hour:"numeric",minute:"2-digit"})+" IST":"Unavailable"}</small>}
    </div>
   </td>)}</tr>
   {groups.map(g=><MetricGroup key={g.title} title={g.title} start={g.start} end={g.end} columns={columns}/>)}
   <tr role="row"><th role="rowheader" scope="row">Full issue research</th>{columns.map(({issue})=><td key={key(issue)} role="cell"><button type="button" className="v2-outline ipo-matrix-action" aria-label={"Open full issue research for "+issue.name} onClick={()=>onOpen(issue)}>Explore ↗</button></td>)}</tr>
  </tbody>
 </table>;
}
function MetricGroup({title,start,end,columns}:{title:string;start:number;end:number;columns:{issue:ComparableIpo;metrics:ReturnType<typeof compareOffer>}[]}){
 return <>
  <tr className="ipo-matrix-group" role="row"><th scope="colgroup" role="columnheader" colSpan={columns.length+1}>{title}</th></tr>
  {columns[0].metrics.slice(start,end).map((metric,i)=><tr role="row" key={metric.label}>
   <th role="rowheader" scope="row">{metric.label}</th>
   {columns.map(({issue,metrics})=>{const m=metrics[start+i];return <td key={key(issue)} role="cell"><strong className="ipo-matrix-value" data-missing={m.value==="Unavailable"}>{m.value}</strong>{m.note&&<small>{m.note}</small>}</td>})}
  </tr>)}
 </>;
}
export default function IpoCompare({rows,onOpen}:{rows:readonly (Ipo|PublicIpo)[];onOpen:(r:PublicIpo)=>void}){
 const [open,setOpen]=useState(false),[ids,setIds]=useState<string[]>([]);
 const candidates=useMemo(()=>activeComparableIpos(rows,today()),[rows]);
 const slots=Array.from({length:IPO_COMPARE_LIMIT},(_,i)=>candidates.find(c=>key(c)===ids[i]));
 function launch(){setIds(candidates.slice(0,2).map(key));setOpen(true);}
 return <section className="v2-breadth ipo-compare" aria-labelledby="ipo-compare-title">
  <header className="v2-breadth-header"><div><div className="section-kicker">RESEARCH / SIDE BY SIDE</div><h2 id="ipo-compare-title">Compare active IPOs</h2><p>Compare current offer terms, reported financials and source coverage. No winner score is produced.</p></div><button className="v2-outline" type="button" aria-expanded={open} disabled={!open&&candidates.length<2} onClick={()=>open?setOpen(false):launch()}>{open?"Close comparison":"Compare issues ↗"}</button></header>
  {!open&&<p className="ipo-compare-caption">{candidates.length>=2?candidates.length+" eligible active source records · choose up to three": "At least two distinct active issue records are required."}</p>}
  {open&&<><div className="ipo-compare-selects">{Array.from({length:IPO_COMPARE_LIMIT},(_,i)=><div key={i}><span>Issue {i+1}{i===2?" (optional)":""}</span><PremiumSelect ariaLabel={"Compare issue "+(i+1)} value={ids[i]??""} onChange={v=>setIds(prev=>Array.from({length:IPO_COMPARE_LIMIT},(_,j)=>j===i?v:prev[j]??""))} options={[{value:"",label:"Choose an issue"},...candidates.map(r=>({value:key(r),label:r.name,hint:r.board+" · "+r.opens+" – "+r.closes,disabled:ids.some((id,j)=>id===key(r)&&j!==i)}))]}/></div>)}</div>
   <ComparisonMatrix slots={slots} onOpen={onOpen}/>
   <p className="ipo-compare-caption">Financial reporting periods are not verified; values are not necessarily comparable. GMP is unofficial. Missing fields are not negative scores. Consult the original offer documents.</p>
  </>}
 </section>;
}
