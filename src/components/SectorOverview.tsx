import {useEffect,useState} from "react";
import {rankedSectors,validSectorOverview,type SectorOverview as Snapshot,type SectorScope} from "../lib/sector-overview";
const format=(v:number)=>`${v>0?"+":""}${v.toFixed(2)}%`;
const label=(s:string)=>s.replace(/^NIFTY /,"").split(" ").map(w=>w==="IT"||w==="FMCG"?w:w[0]+w.slice(1).toLowerCase()).join(" ");
export default function SectorOverview({onScope,onExplore}:{onScope:(scope:SectorScope)=>void;onExplore:()=>void}){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[error,setError]=useState(false),[busy,setBusy]=useState(true),[refresh,setRefresh]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();setBusy(true);setError(false);
  fetch("/api/market-catalogue?kind=sectors",{signal:controller.signal}).then(async res=>{if(!res.ok)throw Error();const v:unknown=await res.json();if(!validSectorOverview(v))throw Error();if(!controller.signal.aborted)setSnapshot(v);}).catch(()=>{if(!controller.signal.aborted)setError(true);}).finally(()=>{if(!controller.signal.aborted)setBusy(false);});
  return()=>controller.abort();
 },[refresh]);
 const rows=rankedSectors(snapshot?.rows??[]),available=rows.filter(r=>r.mean!==null).length,scale=Math.max(1,...rows.map(r=>Math.abs(r.mean??0)));
 return <section className="v2-breadth sector-overview" aria-labelledby="sector-title" aria-busy={busy}>
  <header className="v2-breadth-header"><div><div className="section-kicker">Market explorer · NSE cash</div><h2 id="sector-title">Sector comparison</h2><p>Equal-weight daily moves across published sector constituents, on one closing session. Not official index returns.</p></div><div className="sector-actions"><button className="v2-outline" onClick={()=>setRefresh(x=>x+1)} disabled={busy}>{busy?"Refreshing…":"↻ Refresh sectors"}</button><button className="v2-outline" onClick={onExplore}>All heatmaps ↗</button></div></header>
  {busy&&!snapshot&&<p role="status" className="v2-heatmap-empty">Retrieving sector constituent lists and daily prices…</p>}
  {error&&<p role="alert" className="inline-warning">{snapshot?"Refresh failed · previous sector comparison displayed.":"Sector data unavailable. Refresh sectors to retry."}</p>}
  {snapshot&&<>
   <div className="sector-summary"><div><span>Trading session (IST)</span><strong>{snapshot.session??"Unavailable"}</strong></div><div><span>Comparable sectors</span><strong>{available} / {rows.length}</strong></div><div><span>Data status</span><strong>{snapshot.stale||error?"Cached · refresh failed":available===rows.length?"End of day":rows.some(r=>r.quoted>0)?"Partial coverage":"Unavailable"}</strong></div></div>
   <p className="sector-method">Ranked by arithmetic mean of constituent daily changes, only when every constituent has a usable quote. Incomplete sectors are shown unranked. Bars share a ±{scale.toFixed(2)}% scale.</p>
   <div className="sector-list" aria-label="Sector performance comparison">{rows.map(r=>{const mean=r.mean,tone=mean===null?"missing":mean>0?"up":mean<0?"down":"flat";return <button key={r.scope} type="button" className="sector-row" onClick={()=>onScope(r.scope)} aria-label={`Open ${r.scope} heatmap; ${mean===null?"unranked":format(mean)}`}>
     <span className="sector-name"><strong>{label(r.scope)}</strong><small>{r.total===null?"Membership unavailable":r.quoted?`${r.quoted}/${r.total} quoted · ${r.up} up · ${r.down} down`:`0/${r.total} quoted · movement unavailable`}</small></span>
     <span className="sector-plot" aria-hidden="true"><i className="sector-zero"/>{mean!==null&&<i className={`sector-fill ${tone}`} style={{left:mean>=0?"50%":`${50-50*Math.abs(mean)/scale}%`,width:`${50*Math.abs(mean)/scale}%`}}/>}</span>
     <span className={`sector-value ${tone}`}>{mean===null?"Unranked":format(mean)}</span><span className={`sector-arrow ${tone}`} aria-hidden="true">{tone==="down"?"↘":tone==="up"?"↗":"→"}</span>
    </button>})}</div>
   <footer>Retrieved {new Date(snapshot.retrievedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST · Current published memberships, not historical point-in-time membership; sectors overlap. <a href="https://www.nseindia.com/all-reports" target="_blank" rel="noreferrer">NSE daily reports ↗</a></footer>
  </>}
 </section>;
}
