import type {Ipo} from "../lib/market-catalogue";
const rupee=(n:number|null)=>n===null?"Unavailable":"₹"+n.toLocaleString("en-IN",{maximumFractionDigits:2});
export default function IpoGmpObservation({issue,compact=false}:{issue:Ipo;compact?:boolean}){
 const observation=issue.gmpObservation;
 if(issue.gmp===null||!issue.gmpSource||!issue.gmpAsOf)return <p className="ipo-gmp-missing">No attributed grey-market quote for this issue yet — GMP is unofficial and many issues never have one.</p>;
 return <div className={"ipo-gmp-observation"+(compact?" compact":"")}>
   <div className="ipo-gmp-observation-head"><span>Unofficial reported premium</span><strong>{rupee(issue.gmp)}</strong></div>
   {observation&&(observation.minimum!==null&&observation.maximum!==null||observation.trackers!==null)&&<dl>{observation.minimum!==null&&observation.maximum!==null&&<div><dt>Reported range</dt><dd>{rupee(observation.minimum)+" – "+rupee(observation.maximum)}</dd></div>}{observation.trackers!==null&&<div><dt>Trackers reporting</dt><dd>{observation.trackers}</dd></div>}</dl>}
   <p>{observation?<a href={observation.sourceUrl} target="_blank" rel="noreferrer">GMP Today ↗</a>:issue.gmpSource} · {observation?"Sample feed update":"Source timestamp"} {new Date(issue.gmpAsOf).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</p>
   <p className="ipo-gmp-sebi">SEBI advisory (23 Nov 2026): grey-market premium figures are unofficial, unverified and unregulated; SEBI has advised that their publication may be discontinued and investors should not treat GMP as a listing-price or return indicator. No investor-protection or dispute recourse applies to grey-market dealings.</p>
   {!compact&&<details className="ipo-gmp-why"><summary>Why sources disagree</summary><p>There is no official GMP source. Figures come from informal dealer quotes circulating by phone and messaging apps, and each tracker site publishes its own read — so sites routinely differ, sometimes widely. That is why this panel shows a median with the reported range and tracker count, never a single bare number. Historically, final GMP has often over-promised the listing outcome; treat it as gossip with a timestamp, and read the prospectus instead.</p></details>}
   {!compact&&observation&&<p>Matched provider name: {observation.providerName}. The reported range is not a forecast and does not represent exchange-traded prices.</p>}
 </div>;
}
