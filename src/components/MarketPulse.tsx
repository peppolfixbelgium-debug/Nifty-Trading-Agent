import {useEffect,useState} from "react";
import {validMarketPulse,type MarketPulse as Snapshot} from "../lib/market-pulse";
import type {HeatmapRow} from "../lib/index-heatmap";
import {normalizeChartTicker} from "../lib/chart-symbol";

const number=(n:number)=>n.toLocaleString("en-IN");
const time=(v:string)=>new Date(v).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"})+" IST";
function Movers({title,rows,tone,onChart}:{title:string;rows:HeatmapRow[];tone:"up"|"down";onChart:(s:string)=>void}){
 return <section className="pulse-movers" aria-label={title}><h3>{title}</h3>
  {rows.length?rows.map(r=>{const ticker=normalizeChartTicker(r.symbol);return <button key={r.symbol} disabled={!ticker} onClick={()=>ticker&&onChart(ticker)} aria-label={r.symbol+" "+(r.change!>0?"+":"")+r.change!.toFixed(2)+"%"+(ticker?", open chart":", chart unsupported")}><span><strong>{r.symbol}</strong><small>{r.name}</small></span><b className={tone}>{r.change!>0?"+":""}{r.change!.toFixed(2)}%</b><span aria-hidden="true" className={tone}>{tone==="down"?"↘":"↗"}</span></button>}):<p>No {tone==="up"?"advancing":"declining"} stocks in usable data.</p>}
 </section>;
}
export default function MarketPulse({onExplore,onChart}:{onExplore:()=>void;onChart:(s:string)=>void}){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();setBusy(true);setError(false);
  fetch("/api/market-catalogue?kind=heatmap&scope=ALL+NSE&summary=1",{signal:controller.signal})
   .then(async r=>{if(!r.ok)throw Error();const v:unknown=await r.json();if(!validMarketPulse(v))throw Error();if(!controller.signal.aborted)setSnapshot(v);})
   .catch(()=>{if(!controller.signal.aborted)setError(true);}).finally(()=>{if(!controller.signal.aborted)setBusy(false);});
  return()=>controller.abort();
 },[retry]);
 const c=snapshot?.coverage,hasQuotes=!!c?.quoted;
 const groups=c?[{label:"Advancing",n:c.up,tone:"up"},{label:"Declining",n:c.down,tone:"down"},{label:"Unchanged",n:c.flat,tone:"flat"},{label:"No data",n:c.missing,tone:"missing"}]:[];
 return <section className="v2-breadth market-pulse" aria-labelledby="market-pulse-title" aria-busy={busy}>
  <header className="v2-breadth-header"><div><div className="section-kicker">Market internals · all NSE</div><h2 id="market-pulse-title">All-NSE market pulse</h2><p>Broad-market breadth and daily leaders, independent of the curated strategy scanner.</p></div><div className="sector-actions"><button className="v2-outline" onClick={()=>setRetry(x=>x+1)} disabled={busy}>{busy?"Refreshing…":"↻ Refresh breadth"}</button><button className="v2-outline" onClick={onExplore}>Explore all stocks ↗</button></div></header>
  {busy&&!snapshot&&<p role="status" className="v2-heatmap-empty">Retrieving all-NSE market coverage…</p>}
  {error&&<p role="alert" className="inline-warning">{snapshot?"Refresh failed · previous market pulse displayed.":"Market breadth unavailable. Refresh breadth to retry."}</p>}
  {snapshot&&c&&<>
   <div className="pulse-meta"><span className="pulse-source" data-warning={!hasQuotes||snapshot.stale||snapshot.catalogueStale||error}>{!hasQuotes?"Listing directory only · quotes unavailable":snapshot.quoteSource==="nse-cash-eod"?"NSE cash-market close · end of day":"Total Market index snapshot · partial universe"}</span><span>{snapshot.quoteSource==="nse-cash-eod"?"Session (IST)":"Exchange timestamp"}: <strong>{snapshot.sourceTime??"Unavailable"}</strong></span>{(snapshot.stale||snapshot.catalogueStale||error)&&<span className="pulse-cached">Cached / previous data</span>}</div>
   <div className="pulse-grid"><div className="pulse-big"><span>Usable daily changes</span><strong>{number(c.quoted)} <small>of {number(c.total)} listings</small></strong><div className="pulse-coverage"><span style={{width:100*c.quoted/c.total+"%"}}/></div><span>{(100*c.quoted/c.total).toFixed(1)}% quote coverage</span></div><div className="pulse-big"><span>Advance / decline ratio</span><strong>{!hasQuotes?"—":c.down===0?"N/A":(c.up/c.down).toFixed(2)}<small>{hasQuotes&&c.down>0?"×":""}</small></strong><span className="pulse-ratio-note">{!hasQuotes?"No usable price changes":c.down===0?"No declining stocks in usable quotes":number(c.up)+" advancing / "+number(c.down)+" declining"}</span></div></div>
   <div className="v2-breadth-bar" role="img" aria-label={groups.map(g=>g.label+": "+(!hasQuotes&&g.tone!=="missing"?"unavailable":g.n)).join(", ")}>{groups.filter(g=>g.n>0).map(g=><span key={g.tone} className={g.tone} style={{flex:g.n}}/>)}</div>
   <div className="v2-breadth-metrics">{groups.map(g=><div key={g.tone}><i className={"v2-breadth-dot "+g.tone} aria-hidden="true"/><span>{g.label}</span><strong>{!hasQuotes&&g.tone!=="missing"?"—":number(g.n)}</strong></div>)}</div>
   {hasQuotes?<div className="pulse-leaders"><Movers title="Top gainers" rows={snapshot.gainers} tone="up" onChart={onChart}/><Movers title="Top losers" rows={snapshot.losers} tone="down" onChart={onChart}/></div>:<p className="v2-heatmap-empty">Daily leaders unavailable. Listings are not evidence of price coverage.</p>}
   <footer>Retrieved {time(snapshot.retrievedAt)} · Listings {time(snapshot.catalogueAt!)}. Leaders are ranked only among usable daily changes; not recommendations. <a href="https://www.nseindia.com/all-reports" target="_blank" rel="noreferrer">NSE daily reports ↗</a></footer>
  </>}
 </section>;
}
