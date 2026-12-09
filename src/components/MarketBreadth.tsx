import { UNIVERSE } from "../lib/universe";
import { useState } from "react";
import type { ScanResponse } from "../lib/types";
import { dailyChange, marketBreadth, freshnessLabel } from "../lib/market-breadth";
export default function MarketBreadth({data, loading, error, restored=false, onChart}: {data:ScanResponse|null;loading:boolean;error:boolean;restored?:boolean;onChart:(symbol:string)=>void}) {
 const [filter,setFilter]=useState<"all"|"up"|"down"|"missing">("all");
 const rows=data?.results??[];
 const breadth=marketBreadth(rows);
 const groups=[{name:"Advancing",value:breadth.advances,tone:"up"},{name:"Declining",value:breadth.declines,tone:"down"},{name:"Unchanged",value:breadth.unchanged,tone:"flat"},{name:"Unavailable",value:breadth.unavailable,tone:"missing"}];
 const visible=rows.filter(row=>{const change=dailyChange(row);return filter==="all"||(filter==="missing"?change===null:change!==null&&(filter==="up"?change>0:change<0));}).sort((a,b)=>(dailyChange(b)??-Infinity)-(dailyChange(a)??-Infinity));
 return <section className="v2-breadth" aria-labelledby="breadth-title" aria-busy={loading}>
 <header className="v2-breadth-header"><div><div className="section-kicker">MARKET INTERNALS</div><h2 id="breadth-title">Market breadth &amp; heatmap</h2><p>Daily moves across a curated {UNIVERSE.length}-stock NSE universe, equally weighted. Not the official Nifty 50 index.</p></div><span className="v2-breadth-stamp">{data?(restored?"Saved browser snapshot":freshnessLabel(data.generatedAt,data.cached)):"Awaiting snapshot"}</span></header>
 {error&&data&&<p className="inline-warning">Refresh failed. Previous snapshot displayed.</p>}
 {data&&breadth.total>0?<><div className="v2-breadth-bar" role="img" aria-label={groups.map(g=>g.name+": "+g.value).join(", ")}>{groups.filter(g=>g.value>0).map(g=><span key={g.tone} className={g.tone} style={{flex:g.value}}/>)}</div>
 <div className="v2-breadth-metrics">{groups.map(g=><div key={g.tone}><span className={"v2-breadth-dot "+g.tone}/><span>{g.name}</span><strong>{g.value}</strong></div>)}</div>
 <div className="v2-heatmap-toolbar"><span>{breadth.observed} of {breadth.total} with usable daily changes</span><div role="group" aria-label="Heatmap filters">{([["all","All"],["up","Up"],["down","Down"],["missing","No data"]] as const).map(([id,label])=><button key={id} aria-pressed={filter===id} onClick={()=>setFilter(id)}>{label}</button>)}</div></div>
 <div className="v2-heatmap">{visible.map(row=>{const change=dailyChange(row);const tone=change===null?"missing":change>0?"up":change<0?"down":"flat";return <button key={row.symbol} className={tone} onClick={()=>onChart(row.symbol)} aria-label={"Open chart for "+row.name+"; "+(change===null?"daily change unavailable":change.toFixed(2)+" percent")}><strong>{row.symbol.replace(".NS","")}</strong><span>{change===null?"No data":(change>0?"+":"")+change.toFixed(2)+"%"}</span></button>;})}</div>
 {!visible.length&&<p className="v2-heatmap-empty">No instruments match this filter.</p>}</>:<p className="v2-heatmap-empty">{loading?"Loading market breadth…":"No scan data available. Refresh market to populate the heatmap."}</p>}
 <footer>Snapshot age describes the scan response, not exchange quote freshness. Select an instrument to inspect its chart. Research only.</footer>
 </section>;
}

