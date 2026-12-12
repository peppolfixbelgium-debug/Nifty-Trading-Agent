import {useState} from "react";
import type {Ipo} from "../lib/market-catalogue";
import {gmpAgeHours,parseManualGmp,type ManualGmp} from "../lib/ipo-curated";
function ManualGmpNotes({slug}:{slug:string|null}){
 const key=slug?"nifty-manual-gmp-"+slug:null;
 const [notes,setNotes]=useState<ManualGmp[]>(()=>{try{return key?parseManualGmp(JSON.parse(localStorage.getItem(key)||"[]")):[];}catch{return[];}});
 const [value,setValue]=useState(""),[source,setSource]=useState("");
 if(!key)return null;
 const add=()=>{const v=Number(value);if(!Number.isFinite(v)||!source.trim())return;const next=[...notes,{value:v,source:source.trim(),at:new Date().toISOString()}].slice(-30);setNotes(next);try{localStorage.setItem(key,JSON.stringify(next));}catch{}setValue("");};
 return <div className="ipo-manual-gmp"><h3>Your own GMP notes</h3><p>Seen a quote somewhere we do not carry? Record it with its source. Your notes stay in this browser, are shown separately from feed data, and fade as they age — GMP goes stale within hours.</p>
 {notes.length>0&&<ul>{[...notes].reverse().map((n,i)=>{const age=gmpAgeHours(n.at);return <li key={n.at+i} style={{opacity:age>48?.45:age>12?.7:1}}><strong>₹{n.value.toLocaleString("en-IN")}</strong><span>{n.source} · {new Date(n.at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST{age>12?" · stale":""}</span></li>;})}</ul>}
 <div className="ipo-manual-gmp-form"><label>GMP ₹<input inputMode="decimal" value={value} onChange={e=>setValue(e.target.value)} placeholder="e.g. 45"/></label><label>Where you saw it<input value={source} onChange={e=>setSource(e.target.value)} placeholder="Site or channel name"/></label><button className="v2-outline" onClick={add} disabled={!value||!source.trim()}>Record note</button></div><ManualGmpNotes slug={slug}/></div>;
}
const rupee=(n:number|null)=>n===null?"Unavailable":"₹"+n.toLocaleString("en-IN",{maximumFractionDigits:2});
export default function IpoGmpObservation({issue,compact=false}:{issue:Ipo;compact?:boolean}){
 const observation=issue.gmpObservation;const slug="slug" in issue&&typeof issue.slug==="string"?issue.slug:null;
 if(issue.gmp===null||!issue.gmpSource||!issue.gmpAsOf)return <><p className="ipo-gmp-missing">No attributed grey-market quote for this issue in our licensed sample yet — GMP is unofficial and many issues never have one. The SEBI advisory below still applies to any quote you see elsewhere.</p><p className="ipo-gmp-sebi">SEBI advisory (23 Nov 2026): grey-market premium figures are unofficial, unverified and unregulated; do not treat GMP as a listing-price or return indicator.</p><ManualGmpNotes slug={slug}/></>;
 return <div className={"ipo-gmp-observation"+(compact?" compact":"")}>
   <div className="ipo-gmp-observation-head"><span>Unofficial reported premium</span><strong>{rupee(issue.gmp)}</strong></div>
   {observation&&(observation.minimum!==null&&observation.maximum!==null||observation.trackers!==null)&&<dl>{observation.minimum!==null&&observation.maximum!==null&&<div><dt>Reported range</dt><dd>{rupee(observation.minimum)+" – "+rupee(observation.maximum)}</dd></div>}{observation.trackers!==null&&<div><dt>Trackers reporting</dt><dd>{observation.trackers}</dd></div>}</dl>}
   <p>{observation?<a href={observation.sourceUrl} target="_blank" rel="noreferrer">GMP Today ↗</a>:issue.gmpSource} · {observation?"Sample feed update":"Source timestamp"} {new Date(issue.gmpAsOf).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</p>
   <p className="ipo-gmp-sebi">SEBI advisory (23 Nov 2026): grey-market premium figures are unofficial, unverified and unregulated; SEBI has advised that their publication may be discontinued and investors should not treat GMP as a listing-price or return indicator. No investor-protection or dispute recourse applies to grey-market dealings.</p>
   {!compact&&<details className="ipo-gmp-why"><summary>Why sources disagree</summary><p>There is no official GMP source. Figures come from informal dealer quotes circulating by phone and messaging apps, and each tracker site publishes its own read — so sites routinely differ, sometimes widely. That is why this panel shows a median with the reported range and tracker count, never a single bare number. Historically, final GMP has often over-promised the listing outcome; treat it as gossip with a timestamp, and read the prospectus instead.</p></details>}
   {!compact&&observation&&<p>Matched provider name: {observation.providerName}. The reported range is not a forecast and does not represent exchange-traded prices.</p>}
 <ManualGmpNotes slug={slug}/></div>;
}
