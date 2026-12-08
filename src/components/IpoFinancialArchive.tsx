import {useState} from "react";
import {financialProfiles} from "../lib/ipo-financial-profiles";
export default function IpoFinancialArchive(){
 const [selected,setSelected]=useState<string|null>(null);
 const profile=selected?financialProfiles[selected]:null;
 return <section className="ipo-research-panel ipo-financial-archive" aria-label="Company financial research"><div className="section-kicker">FUNDAMENTALS / RESEARCH ARCHIVE</div><h2>Company financials & peer benchmarks</h2><p>Previously captured offer-document research from your existing IPO Intelligence project. Historical reference only; figures and offer prices have not been independently refreshed.</p><div className="ipo-archive-picker">{Object.entries(financialProfiles).map(([id,p])=><button key={id} aria-pressed={selected===id} onClick={()=>setSelected(id)}>{p.issuerLabel}</button>)}</div>
 {profile&&<><h2>{profile.issuerLabel}</h2><p>{profile.periodLabel}</p><p>{profile.peerNote}</p><div className="ipo-peer-scroll" tabIndex={0} role="region" aria-label="Financial peer comparison"><table><thead><tr><th>Metric</th><th>{profile.issuerLabel}</th>{profile.peers.map(p=><th key={p}>{p}</th>)}</tr></thead><tbody>{profile.metrics.map(m=><tr key={m.label}><th scope="row">{m.label}{m.note&&<small>{m.note}</small>}</th>{m.values.map((v,i)=><td key={i}>{v}</td>)}</tr>)}</tbody></table></div><h2>Balance sheet & cash quality</h2><div className="ipo-research-metrics">{profile.balanceSheet.map(m=><div key={m.label}><span>{m.label}</span><strong>{m.value}</strong>{m.note&&<p>{m.note}</p>}</div>)}</div><p>Captured source: <a href={profile.sourceUrl} target="_blank" rel="noreferrer">{profile.sourceLabel} ↗</a>. Verify against the original prospectus.</p></>}
 </section>;
}
