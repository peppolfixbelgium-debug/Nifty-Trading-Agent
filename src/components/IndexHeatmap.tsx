import type { CSSProperties } from "react";
import PremiumSelect from "./PremiumSelect";
import {useEffect,useMemo,useState} from "react";
import {HEATMAP_SCOPES,heatmapCoverage,heatmapRows,heatmapStrength,validHeatmapSnapshot,type HeatmapSnapshot,type HeatmapMovement,type HeatmapSort} from "../lib/index-heatmap";
import {indexConstituentUrl} from "../lib/index-constituents";
import {normalizeChartTicker} from "../lib/chart-symbol";

const PAGE_SIZE=120;
const movementOptions: {id: HeatmapMovement;label:string}[]=[{id:"all",label:"All"},{id:"up",label:"Advancing"},{id:"down",label:"Declining"},{id:"flat",label:"Unchanged"},{id:"missing",label:"No data"}];
const timestamp=(value:string)=>new Date(value).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"})+" IST";
const number=(n:number)=>n.toLocaleString("en-IN");

export default function IndexHeatmap({onChart}:{onChart:(symbol:string)=>void}){
 const [scope,setScope]=useState<string>(()=>{const requested=new URLSearchParams(window.location.search).get("scope");return HEATMAP_SCOPES.some(s=>s===requested)?requested!:"ALL NSE";}),[snapshot,setSnapshot]=useState<HeatmapSnapshot|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(true),[query,setQuery]=useState(""),[filter,setFilter]=useState<HeatmapMovement>("all"),[retry,setRetry]=useState(0),[sort,setSort]=useState<HeatmapSort>("change"),[page,setPage]=useState(1);
 useEffect(()=>{
   const controller=new AbortController();setBusy(true);setError("");setSnapshot(null);setPage(1);
   fetch("/api/market-catalogue?"+new URLSearchParams({kind:"heatmap",scope}),{signal:controller.signal})
    .then(async r=>{if(!r.ok)throw Error("NSE snapshot unavailable. Try again.");const data:unknown=await r.json();if(!validHeatmapSnapshot(data,scope))throw Error("Invalid market snapshot. Try again.");if(!controller.signal.aborted)setSnapshot(data);})
    .catch(e=>{if(!controller.signal.aborted)setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setBusy(false);});
   return()=>controller.abort();
 },[scope,retry]);
 const rows=snapshot?.scope===scope?snapshot.rows:[];
 const coverage=useMemo(()=>heatmapCoverage(rows),[rows]);
 const visible=useMemo(()=>heatmapRows(rows,query,filter,sort),[rows,query,filter,sort]);
 const count=visible.length,pages=Math.max(1,Math.ceil(count/PAGE_SIZE)),current=Math.min(page,pages);
 const pageRows=visible.slice((current-1)*PAGE_SIZE,current*PAGE_SIZE);const vols=pageRows.map(r=>r.volume??0).filter(v=>v>0).sort((a,b)=>a-b);const volAt=(q:number)=>vols.length?vols[Math.min(vols.length-1,Math.floor(q*vols.length))]:Infinity;const tileClass=(v:number|null)=>v===null||v<=0?"":v>=volAt(.9)?" tile-lg":v>=volAt(.65)?" tile-wide":"";
 const segments=[{label:"Advancing",n:coverage.up,kind:"up"},{label:"Declining",n:coverage.down,kind:"down"},{label:"Unchanged",n:coverage.flat,kind:"flat"},{label:"No data",n:coverage.missing,kind:"missing"}];
 const counts={all:coverage.total,up:coverage.up,down:coverage.down,flat:coverage.flat,missing:coverage.missing};
 return <section className="v2-breadth index-heatmap" aria-busy={busy} aria-labelledby="market-heatmap-title">
 <header className="v2-breadth-header"><div><div className="section-kicker">Market explorer</div><h2 id="market-heatmap-title">Market heatmaps</h2><p>Explore NSE listings, broad-market indices and sectors independently of the strategy scanner.</p></div><button onClick={()=>setRetry(x=>x+1)} disabled={busy}>{busy?"Refreshing…":"↻ Refresh"}</button></header>
 <div className="heatmap-controls"><div><label>Market universe</label><PremiumSelect ariaLabel="Market universe" value={scope} onChange={v=>{setScope(v);const url=new URL(window.location.href);if(v==="ALL NSE")url.searchParams.delete("scope");else url.searchParams.set("scope",v);window.history.replaceState({},"",url);setQuery("");setFilter("all");setPage(1);}} options={["ALL NSE",...HEATMAP_SCOPES].map(s=>({value:s,label:s==="ALL NSE"?"All NSE listed equities":s,hint:s==="ALL NSE"?"Listing directory + latest cash-market report":"Index constituents + available daily prices"}))}/></div><div><label>Sort by</label><PremiumSelect ariaLabel="Sort heatmap" value={sort} onChange={v=>{setSort(v as HeatmapSort);setPage(1);}} options={[{value:"change",label:"Top gainers"},{value:"losers",label:"Top losers"},{value:"volume",label:"Trading volume"},{value:"symbol",label:"Stock symbol"}]}/></div></div>
 {scope==="ALL NSE"&&<p className="heatmap-note">All NSE equity listing symbols are included. The latest available cash-market closing report is preferred; the Total Market index snapshot is a fallback. BSE is not connected.</p>}
 {scope!=="ALL NSE"&&<p className="heatmap-note">Index and sector views use the exchange snapshot when available, with a dated cash-market fallback for the currently published constituents.</p>}
 {busy&&<div className="v2-heatmap-empty" role="status">Retrieving exchange snapshot…</div>}
 {error&&<div role="alert" className="v2-heatmap-empty"><p>{error}</p><button className="v2-outline" onClick={()=>setRetry(x=>x+1)}>Try again</button></div>}
 {snapshot&&snapshot.scope===scope&&<>
   <div className="heatmap-status">
     <strong data-state={snapshot.quoteStatus==="unavailable"||snapshot.stale?"warning":"neutral"}>{snapshot.quoteStatus==="unavailable"?(snapshot.membershipAt?"Index constituents only · quotes unavailable":"Listing directory only · quotes unavailable"):snapshot.stale?"Cached snapshot · refresh failed":snapshot.quoteSource==="nse-cash-eod"?"NSE cash-market close · end of day":"NSE public index snapshot · not a live feed"}</strong>
     <dl><div><dt>{snapshot.quoteSource==="nse-cash-eod"?"Trading session (IST)":"Exchange timestamp"}</dt><dd>{snapshot.sourceTime??"Unavailable"}</dd></div><div><dt>Retrieved</dt><dd>{timestamp(snapshot.retrievedAt)}</dd></div>{snapshot.catalogueAt&&<div><dt>Listing catalogue{snapshot.catalogueStale?" (cached)":""}</dt><dd>{timestamp(snapshot.catalogueAt)}</dd></div>}{snapshot.membershipAt&&<div><dt>Constituents retrieved</dt><dd>{timestamp(snapshot.membershipAt)}</dd></div>}</dl>
     {snapshot.membershipAt&&<p>Current published membership, not historical membership for the price session. Non-tradable exchange dummy entries are excluded. <a href={indexConstituentUrl(scope)??undefined} target="_blank" rel="noreferrer">NSE constituent file ↗</a></p>}
     {snapshot.quoteSource==="nse-cash-eod"&&<p>Daily change = close versus exchange-reported previous close. <a href="https://www.nseindia.com/all-reports" target="_blank" rel="noreferrer">NSE daily reports ↗</a></p>}
   </div>
   <div className="heatmap-coverage"><div><span>Usable daily changes</span><strong>{number(coverage.quoted)} <small>of {number(coverage.total)}</small></strong></div><div><span>Quote coverage</span><strong>{coverage.total?(100*coverage.quoted/coverage.total).toFixed(1):"0.0"}%</strong></div></div>
   <div className="v2-breadth-bar heatmap-movement-bar" role="img" aria-label={segments.map(s=>s.label+": "+s.n).join(", ")}>{segments.filter(s=>s.n>0).map(s=><span key={s.kind} className={s.kind} style={{flex:s.n}}/>)}</div>
   <div className="v2-breadth-metrics heatmap-metrics">{segments.map(s=><div key={s.kind}><i className={"v2-breadth-dot "+s.kind} aria-hidden="true"/><span>{s.label}</span><strong>{snapshot.quoteStatus==="unavailable"&&s.kind!=="missing"?"—":number(s.n)}</strong></div>)}</div>
   <div className="heatmap-filter-controls"><label>Find stock<input placeholder="Ticker or company" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}}/></label><div className="v2-heatmap-toolbar"><div role="group" aria-label="Index movement">{movementOptions.map(s=><button key={s.id} onClick={()=>{setFilter(s.id);setPage(1);}} aria-pressed={filter===s.id}>{s.label} <small>{number(counts[s.id])}</small></button>)}</div></div></div>
   <div className="heatmap-results-title"><p role="status">{count?number((current-1)*PAGE_SIZE+1)+"–"+number(Math.min(current*PAGE_SIZE,count)):"0"} of {number(count)} matching · Tile size = traded volume</p>{(query||filter!=="all")&&<button className="v2-outline" onClick={()=>{setQuery("");setFilter("all");setPage(1);}}>Clear filters</button>}</div>
   <div className="heatmap-intensity" aria-label="Color intensity legend"><span>Daily change</span><span className="heatmap-scale" aria-hidden="true"><i className="heatmap-gradient down"/><i className="heatmap-gradient up"/></span><span>−20%</span><span>0</span><span>+20%</span><span className="heatmap-scale-note">Colour deepens continuously with magnitude</span></div>
   <div className="v2-heatmap">{pageRows.map(r=>{const ticker=normalizeChartTicker(r.symbol);const change=r.change===null?"No data":(r.change>0?"+":"")+r.change.toFixed(2)+"%";const heat=r.change===null?0:Math.min(62,6+Math.abs(r.change)*2.8);return <button key={r.symbol} data-strength={heatmapStrength(r.change)} data-strong={heat>=40||undefined} style={{"--heat":heat+"%"} as CSSProperties} className={(r.change===null?"missing":r.change>0?"up":r.change<0?"down":"flat")+tileClass(r.volume)} disabled={!ticker} onClick={()=>ticker&&onChart(ticker)} title={r.name} aria-label={r.symbol+", "+r.name+", "+change+(ticker?", open chart":", chart unsupported")}><strong>{r.symbol}</strong><span>{change}</span></button>;})}</div>
   {!count&&<p className="v2-heatmap-empty">No matching instruments. Change the search or movement filter.</p>}
   {pages>1&&<nav className="v2-catalogue-pages" aria-label="Heatmap pages"><button disabled={current===1} onClick={()=>setPage(current-1)}>Previous</button><span>Page {current} of {pages}</span><button disabled={current===pages} onClick={()=>setPage(current+1)}>Next</button></nav>}
   <footer>Coverage is based on available daily price changes, not market-cap weights. Chart eligibility and provider availability are checked independently.</footer>
 </>}
 </section>;
}
