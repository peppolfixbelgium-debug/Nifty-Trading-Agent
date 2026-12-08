import {useEffect,useState} from "react";
import type {Listing,Ipo} from "../lib/market-catalogue";
type Catalogue={rows:Listing[];total:number;universeSize:number;asOf:string;source:string;stale:boolean};
type IpoFeed={rows:Ipo[];fetchedAt:string;source:string};
export default function MarketCatalogue({ipo,onResearch}:{ipo:boolean;onResearch:(symbol:string)=>void}){
 const [query,setQuery]=useState(""),[page,setPage]=useState(1),[request,setRequest]=useState(0);
 const [data,setData]=useState<Catalogue|IpoFeed|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(true);
 useEffect(()=>{const abort=new AbortController();setBusy(true);setError("");setData(null);
 const timer=setTimeout(async()=>{try{const res=await fetch(ipo?"/api/ipos":"/api/market-catalogue?"+new URLSearchParams({q:query,page:String(page)}),{signal:abort.signal});const body=await res.json();if(!res.ok)throw Error(body.error||"Provider unavailable");if(!abort.signal.aborted)setData(body);}catch(e){if(!abort.signal.aborted)setError(e instanceof Error?e.message:"Provider unavailable");}finally{if(!abort.signal.aborted)setBusy(false);}},250);
 return()=>{clearTimeout(timer);abort.abort();};},[ipo,query,page,request]);
 const listings=data&&"total"in data?data:null;const feed=data&&"fetchedAt"in data?data:null;
 const rupee=(n:number|null)=>n===null?"—":"₹"+n.toLocaleString("en-IN");
 return <section className="v2-catalogue"><header className="v2-catalogue-title"><div><div className="section-kicker">MARKET INTELLIGENCE</div><h1>{ipo?"IPO intelligence":"Market directory"}</h1><p>{ipo?"IPO dates, indicative price bands and attributed grey-market premiums.":"Search the NSE equity listing catalogue, independently of the 50-stock daily scanner."}</p></div><button className="scan-button" onClick={()=>setRequest(v=>v+1)} disabled={busy}>Refresh</button></header>
 {!ipo&&<label className="v2-catalogue-search">Search listed equities<input value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}} placeholder="Ticker, company or series"/></label>}
 {ipo&&<p className="inline-warning">GMP is unofficial, can change rapidly, and does not guarantee a listing price. Unattributed values are omitted.</p>}
 {busy&&<p role="status">Loading source data…</p>}{error&&<div className="error-banner" role="alert">{error}</div>}
 {listings&&<><p className="v2-catalogue-meta">{listings.total} matches · {listings.universeSize} in source · {listings.source} · {listings.stale?"Cached, refresh failed":"Fetched"} {new Date(listings.asOf).toLocaleString("en-IN")}</p><div className="v2-catalogue-grid">{listings.rows.map(r=><article key={r.symbol}><div><h2>{r.symbol}</h2><p>{r.name}</p></div><span className="v2-note-tag">{r.exchange} · {r.series}</span><button onClick={()=>onResearch(r.symbol)}>Stock research ↗</button></article>)}</div>{!listings.rows.length&&<p>No matching listings.</p>}<div className="v2-catalogue-pages"><button disabled={page===1} onClick={()=>setPage(v=>v-1)}>Previous</button><span>Page {page}</span><button disabled={page*30>=listings.total} onClick={()=>setPage(v=>v+1)}>Next</button></div></>}
 {feed&&<><p className="v2-catalogue-meta">{feed.source} · Retrieved {new Date(feed.fetchedAt).toLocaleString("en-IN")}</p><div className="v2-catalogue-grid">{feed.rows.map((r,i)=><article key={r.name+i}><h2>{r.name}</h2><p>{r.exchange} · {r.opens} – {r.closes}</p><dl><div><dt>Price band</dt><dd>{rupee(r.priceLow)} – {rupee(r.priceHigh)}</dd></div><div><dt>Indicative GMP</dt><dd>{rupee(r.gmp)}</dd></div></dl><p>{r.gmpSource? "GMP: "+r.gmpSource+" · "+r.gmpAsOf:"No attributed GMP available"}</p></article>)}</div>{!feed.rows.length&&<p>No IPO records returned by the configured source.</p>}</>}
 </section>;
}
